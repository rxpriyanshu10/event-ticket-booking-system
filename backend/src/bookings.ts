import express from "express";
import { z } from "zod";
import type { Booking, PrismaClient } from "./generated/prisma/client.js";
import { lockEvent } from "./inventory.js";

const id = z.string().regex(/^[1-9]\d*$/).transform(Number).pipe(z.int().max(2_147_483_647));
const order = z.strictObject({ tickets: z.int().positive().max(2_147_483_647) });

function serialize<T extends Booking>(row: T) {
  return { ...row, totalPaise: row.totalPaise.toString() };
}

function book(db: PrismaClient, userId: number, eventId: number, tickets: number) {
  return db.$transaction(async (tx) => {
    const event = await lockEvent(tx, eventId);
    if (!event) return { code: 404, error: "Event not found" };
    const bookedAt = new Date();
    if (event.startsAt <= bookedAt) return { code: 409, error: "Event has started" };
    if (tickets > event.availableSeats) return { code: 409, error: "Insufficient seats" };

    await tx.event.update({
      where: { id: eventId },
      data: { availableSeats: { decrement: tickets } },
    });
    const unitPricePaise = event.ticketPricePaise;
    return tx.booking.create({
      data: {
        userId, eventId, tickets, bookedAt, unitPricePaise,
        totalPaise: BigInt(unitPricePaise) * BigInt(tickets),
      },
    });
  });
}

function cancel(db: PrismaClient, userId: number, bookingId: number) {
  return db.$transaction(async (tx) => {
    const owned = { id: bookingId, userId };
    const booking = await tx.booking.findUnique({ where: owned, select: { eventId: true } });
    if (!booking) return { code: 404, error: "Booking not found" };

    // The lookup establishes ownership only. Decide status after locking the event.
    const event = await lockEvent(tx, booking.eventId);
    if (!event) return { code: 409, error: "Booking already cancelled" };
    if (event.startsAt <= new Date()) return { code: 409, error: "Event has started" };
    const [cancelled] = await tx.booking.updateManyAndReturn({
      where: { ...owned, status: "CONFIRMED" },
      data: { status: "CANCELLED" },
    });
    if (!cancelled) return { code: 409, error: "Booking already cancelled" };
    await tx.event.update({
      where: { id: booking.eventId },
      data: { availableSeats: { increment: cancelled.tickets } },
    });
    return cancelled;
  });
}

export function bookingRoutes(db: PrismaClient) {
  const router = express.Router();
  router.get("/bookings/me", async (req, res) => {
    if (Object.keys(req.query).length) {
      return res.status(400).json({ error: "Booking history accepts no query parameters" });
    }
    const rows = await db.booking.findMany({
      where: { userId: res.locals.userId },
      orderBy: [{ bookedAt: "desc" }, { id: "desc" }],
      include: {
        event: { select: { code: true, name: true, venue: true, category: true, startsAt: true } },
      },
    });
    return res.json(rows.map(serialize));
  });

  router.post("/events/:id/book", express.json(), async (req, res) => {
    const eventId = id.safeParse(req.params.id);
    const input = order.safeParse(req.body);
    if (!eventId.success) return res.status(400).json({ error: "Invalid event ID" });
    if (!input.success) return res.status(400).json({ error: "Expected a positive integer tickets field" });
    const result = await book(db, res.locals.userId, eventId.data, input.data.tickets);
    if ("error" in result) return res.status(result.code).json({ error: result.error });
    return res.status(201).json(serialize(result));
  });

  router.post("/bookings/:id/cancel", async (req, res) => {
    const bookingId = id.safeParse(req.params.id);
    if (!bookingId.success) return res.status(400).json({ error: "Invalid booking ID" });
    const result = await cancel(db, res.locals.userId, bookingId.data);
    if ("error" in result) return res.status(result.code).json({ error: result.error });
    return res.json(serialize(result));
  });
  return router;
}
