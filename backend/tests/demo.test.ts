import { Client } from "pg";
import { expect, test } from "vitest";
import { openTestDatabase } from "./database.js";
import { seedDemo } from "../src/demo.js";

test("demo creates varied upcoming events once and preserves existing inventory", async () => {
  const { db, eventPrefix, cleanup } = await openTestDatabase();
  const lock = new Client({ connectionString: process.env.TEST_DATABASE_URL });
  try {
    await lock.connect();
    await lock.query("SELECT pg_advisory_lock(418192)");
    const start = Date.now();
    await seedDemo(db, eventPrefix);
    const where = { code: { startsWith: eventPrefix } };
    const events = await db.event.findMany({ where });
    expect(events.length).toBeGreaterThanOrEqual(6);
    expect(events.every(e => e.startsAt.getTime() > start)).toBe(true);
    expect(new Set(events.map(e => e.category)).size).toBeGreaterThanOrEqual(4);
    expect(new Set(events.map(e => e.venue)).size).toBeGreaterThanOrEqual(4);
    expect(events.some(e => !e.ticketPricePaise)).toBe(true);
    expect(events.some(e => e.ticketPricePaise && e.availableSeats)).toBe(true);
    expect(events.some(e => !e.availableSeats)).toBe(true);
    const id = events[0].id;
    await db.event.update({ where: { id }, data: { availableSeats: 99 } });
    await seedDemo(db, eventPrefix);
    expect(await db.event.count({ where })).toBe(events.length);
    expect((await db.event.findUniqueOrThrow({ where: { id } })).availableSeats).toBe(99);
  } finally {
    try { await cleanup(); } finally { await lock.end(); }
  }
});
