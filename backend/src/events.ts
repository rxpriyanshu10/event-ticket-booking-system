import express, { type RequestHandler } from "express";
import { z } from "zod";
import { Prisma, type PrismaClient } from "./generated/prisma/client.js";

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
    try {
      const event = await db.event.create({ data: input.data });
      return res.status(201).json(event);
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
        return res.status(409).json({ error: "Event code already exists" });
      }
      throw error;
    }
  });

  router.get("/", async (_req, res) => {
    const events = await db.event.findMany({
      where: { startsAt: { gt: new Date() } },
      orderBy: [{ startsAt: "asc" }, { id: "asc" }],
    });
    return res.json(events);
  });

  return router;
}
