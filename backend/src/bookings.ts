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

export function bookingRoutes(db: PrismaClient) {
  const router = express.Router();
  router.post("/events/:id/book", express.json(), async (req, res) => {
    const eventId = id.safeParse(req.params.id);
    const input = order.safeParse(req.body);
    if (!eventId.success) return res.status(400).json({ error: "Invalid event ID" });
    if (!input.success) return res.status(400).json({ error: "Expected a positive integer tickets field" });
    const result = await book(db, res.locals.userId, eventId.data, input.data.tickets);
    if ("error" in result) return res.status(result.code).json({ error: result.error });
    return res.status(201).json(serialize(result));
  });
  return router;
}
