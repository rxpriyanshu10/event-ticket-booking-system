import express, { type ErrorRequestHandler, type RequestHandler } from "express";
import { z } from "zod";
import { Prisma, type PrismaClient } from "./generated/prisma/client.js";
import { lockEvent } from "./inventory.js";

const maxInt = 2_147_483_647;
const quantity = z.int().min(0).max(maxInt);
const text = z.string().trim().min(1).refine((s) => !s.includes("\0"));
const newEvent = z.strictObject({
  code: text.toUpperCase(),
  name: text,
  venue: text,
  category: text,
  startsAt: z.iso.datetime({ offset: true }).pipe(z.coerce.date())
    .refine((date) => date.getTime() > Date.now(), "Must be in the future"),
  ticketPricePaise: quantity,
  availableSeats: quantity,
});

// Prisma translates case-insensitive text comparisons to PostgreSQL ILIKE.
const literal = text.transform((s) => s.replace(/[\\%_]/g, "\\$&"));
const price = z.string().regex(/^\d+$/).transform(Number).pipe(quantity);
const eventId = z.string().regex(/^[1-9]\d*$/).transform(Number).pipe(quantity);
const metadata = newEvent.omit({ availableSeats: true });
const addition = z.strictObject({ seats: quantity.positive() });
const filters = z.strictObject({
  name: literal.optional(),
  venue: literal.optional(),
  category: literal.optional(),
  minPricePaise: price.optional(),
  maxPricePaise: price.optional(),
  startDate: z.iso.date().optional(),
  endDate: z.iso.date().optional(),
}).refine(({ minPricePaise, maxPricePaise }) =>
  minPricePaise === undefined || maxPricePaise === undefined || minPricePaise <= maxPricePaise,
  "Minimum price exceeds maximum price",
).refine(({ startDate, endDate }) => !startDate || !endDate || startDate <= endDate,
  "Start date exceeds end date",
);

function indiaMidnight(day: string, nextDay = false) {
  const midnight = new Date(`${day}T00:00:00+05:30`);
  if (nextDay) midnight.setUTCDate(midnight.getUTCDate() + 1);
  return midnight;
}

function requireAdmin(db: PrismaClient): RequestHandler {
  return async (_req, res, next) => {
    const user = await db.user.findUnique({
      where: { id: res.locals.userId },
      select: { role: true },
    });
    if (user?.role !== "ADMIN") {
      return res.status(403).json({ error: "Administrator access required" });
    }
    next();
  };
}

function invalid(error: z.ZodError) {
  const issue = error.issues[0];
  return { error: `${issue.path.join(".") || "Request"}: ${issue.message}` };
}

export function eventRoutes(db: PrismaClient) {
  const router = express.Router();
  const admin = requireAdmin(db);

  router.post("/", admin, express.json(), async (req, res) => {
    const input = newEvent.safeParse(req.body);
    if (!input.success) return res.status(400).json(invalid(input.error));
    const event = await db.event.create({ data: input.data, omit: { deletedAt: true } });
    return res.status(201).json(event);
  });

  router.put("/:id", admin, express.json(), async (req, res) => {
    const id = eventId.safeParse(req.params.id);
    if (!id.success) return res.status(400).json({ error: "Invalid event ID" });
    const input = metadata.safeParse(req.body);
    if (!input.success) return res.status(400).json(invalid(input.error));
    const event = await db.$transaction(async (tx) => {
      const locked = await lockEvent(tx, id.data);
      if (!locked) return null;
      if (locked.startsAt.getTime() !== input.data.startsAt.getTime()) {
        const confirmed = await tx.booking.findFirst({
          where: { eventId: id.data, status: "CONFIRMED" },
          select: { id: true },
        });
        if (confirmed) return "reserved";
      }
      return tx.event.update({ where: { id: id.data }, data: input.data, omit: { deletedAt: true } });
    });
    if (!event) return res.status(404).json({ error: "Event not found" });
    if (event === "reserved") return res.status(409).json({ error: "Confirmed bookings prevent rescheduling" });
    return res.json(event);
  });

  router.delete("/:id", admin, async (req, res) => {
    const id = eventId.safeParse(req.params.id);
    if (!id.success) return res.status(400).json({ error: "Invalid event ID" });
    const outcome = await db.$transaction(async (tx) => {
      const event = await lockEvent(tx, id.data);
      if (!event) return "missing";
      const history = await tx.booking.groupBy({
        by: ["status"],
        where: { eventId: event.id },
      });
      if (history.some((row) => row.status === "CONFIRMED")) return "reserved";
      const where = { id: event.id };
      if (history.length) {
        await tx.event.update({ where, data: { deletedAt: new Date() } });
      } else {
        await tx.event.delete({ where });
      }
      return "deleted";
    });
    if (outcome === "missing") return res.status(404).json({ error: "Event not found" });
    if (outcome === "reserved") return res.status(409).json({ error: "Confirmed bookings prevent deletion" });
    return res.status(204).end();
  });

  router.post("/:id/add-seats", admin, express.json(), async (req, res) => {
    const id = eventId.safeParse(req.params.id);
    if (!id.success) return res.status(400).json({ error: "Invalid event ID" });
    const input = addition.safeParse(req.body);
    if (!input.success) return res.status(400).json(invalid(input.error));
    const { seats } = input.data;

    const updated = await db.$transaction(async (tx) => {
      const event = await lockEvent(tx, id.data);
      if (!event) return null;
      const { _sum } = await tx.booking.aggregate({
        where: { eventId: id.data, status: "CONFIRMED" },
        _sum: { tickets: true },
      });
      const capacity = event.availableSeats + (_sum.tickets ?? 0);
      if (capacity > maxInt - seats) return "overflow";
      return tx.event.update({
        where: { id: id.data },
        omit: { deletedAt: true },
        data: { availableSeats: { increment: seats } },
      });
    });
    if (!updated) return res.status(404).json({ error: "Event not found" });
    if (updated === "overflow") return res.status(409).json({ error: "Seat addition exceeds the inventory limit" });
    return res.json(updated);
  });

  router.get(["/", "/search"], async (req, res) => {
    const input = filters.safeParse(req.path === "/" ? {} : req.query);
    if (!input.success) return res.status(400).json(invalid(input.error));
    const { name, venue, category, minPricePaise, maxPricePaise, startDate, endDate } = input.data;
    const events = await db.event.findMany({
      omit: { deletedAt: true },
      where: {
        deletedAt: null,
        name: name && { contains: name, mode: "insensitive" },
        venue: venue && { contains: venue, mode: "insensitive" },
        category: category && { equals: category, mode: "insensitive" },
        ticketPricePaise: { gte: minPricePaise, lte: maxPricePaise },
        startsAt: {
          gt: new Date(),
          gte: startDate ? indiaMidnight(startDate) : undefined,
          lt: endDate ? indiaMidnight(endDate, true) : undefined,
        },
      },
      orderBy: [{ startsAt: "asc" }, { id: "asc" }],
    });
    return res.json(events);
  });

  const handleEventError: ErrorRequestHandler = (error, _req, res, next) => {
    if (error instanceof Prisma.PrismaClientKnownRequestError) {
      if (error.code === "P2002") return res.status(409).json({ error: "Event code already exists" });
      if (error.code === "P2025") return res.status(404).json({ error: "Event not found" });
    }
    next(error);
  };
  router.use(handleEventError);
  return router;
}
