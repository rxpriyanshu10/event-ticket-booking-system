import { randomBytes } from "node:crypto";
import { SignJWT } from "jose";
import { Client } from "pg";
import request, { type Response } from "supertest";
import { beforeEach, expect, test, vi } from "vitest";
import { createApp } from "../src/app.js";
import { openTestDatabase } from "./database.js";

const now = new Date("2030-06-01T10:00:00.000Z");
const start = new Date(now.getTime() + 60000);
const max = 2_147_483_647;
let db: Awaited<ReturnType<typeof openTestDatabase>>["db"];
let gate: Client;
let api: ReturnType<typeof request>;
let eventId: number;
let userId: number;
let owner: string;
let admin: string;
let details: { code: string; name: string; venue: string; category: string; ticketPricePaise: number; startsAt: string };

beforeEach(async ({ onTestFinished }) => {
  const fixture = await openTestDatabase();
  db = fixture.db;
  gate = new Client({ connectionString: process.env.TEST_DATABASE_URL });
  onTestFinished(async () => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
    try {
      await fixture.cleanup();
    } finally {
      await gate.end();
    }
  });
  await gate.connect();
  await gate.query("SELECT pg_advisory_lock(418192)");
  vi.setSystemTime(now);
  const key = randomBytes(32);
  vi.stubEnv("JWT_SECRET", key.toString("hex"));
  api = request(createApp(db));
  async function identity(email: string, role: "USER" | "ADMIN") {
    const user = await db.user.create({ data: { email, role, passwordHash: "disabled" } });
    const token = await new SignJWT().setProtectedHeader({ alg: "HS256" })
      .setSubject(String(user.id)).setExpirationTime("1h").sign(key);
    return { id: user.id, token };
  }
  const user = await identity(fixture.email, "USER");
  userId = user.id;
  owner = user.token;
  admin = (await identity(fixture.otherEmail, "ADMIN")).token;
  details = {
    code: fixture.eventPrefix + "SHOW", venue: "Stage", name: "Show", category: "Concert",
    ticketPricePaise: 19999, startsAt: start.toISOString(),
  };
  eventId = (await db.event.create({ data: { ...details, availableSeats: 3 } })).id;
});

const book = (tickets: unknown, token = owner, id = eventId) =>
  api.post(`/api/events/${id}/book`).auth(token, { type: "bearer" }).send({ tickets });
const bookings = () => db.booking.findMany({ where: { eventId }, orderBy: { id: "asc" } });
const current = () => db.event.findUniqueOrThrow({ where: { id: eventId } });
const add = (seats: number) =>
  api.post(`/api/events/${eventId}/add-seats`).auth(admin, { type: "bearer" }).send({ seats });
const update = (change: object) =>
  api.put(`/api/events/${eventId}`).auth(admin, { type: "bearer" }).send({ ...details, ...change });
const remove = () => api.delete(`/api/events/${eventId}`).auth(admin, { type: "bearer" });

async function inventory(capacity: number, confirmed: number[]) {
  const rows = (await bookings()).filter((row) => row.status === "CONFIRMED");
  expect(rows.map((row) => row.tickets).sort()).toEqual([...confirmed].sort());
  for (const row of rows) {
    expect(row.totalPaise).toBe(BigInt(row.unitPricePaise) * BigInt(row.tickets));
  }
  expect((await current()).availableSeats + rows.reduce((sum, row) => sum + row.tickets, 0)).toBe(capacity);
}

test("booking persists a confirmed reservation and deducts inventory as one operation", async () => {
  const response = await book(2);
  expect(response.status).toBe(201);
  const expected = {
    id: expect.any(Number), userId, eventId, tickets: 2, unitPricePaise: 19999,
    totalPaise: "39998", bookedAt: now.toISOString(), status: "CONFIRMED",
  };
  expect(response.body).toEqual(expected);
  expect(await bookings()).toEqual([{ ...expected, id: response.body.id, bookedAt: now, totalPaise: 39998n }]);
  await inventory(3, [2]);
  await book(1).expect(201);
  await inventory(3, [2, 1]);
  await book(1).expect(409);
  await inventory(3, [2, 1]);
});

test.each([0, max])("booking multiplies the maximum quantity exactly at price %i", async (price) => {
  await db.event.update({ where: { id: eventId }, data: { availableSeats: max, ticketPricePaise: price } });
  const response = await book(max).expect(201);
  expect(response.body.totalPaise).toBe(price === 0 ? "0" : "4611686014132420609");
  expect((await bookings())[0].totalPaise).toBe(BigInt(response.body.totalPaise));
  await inventory(max, [max]);
});

test("booking rejects invalid quantities and unauthorized or missing resources without side effects", async () => {
  const path = `/api/events/${eventId}/book`;
  await api.post(path).send({ tickets: 1 }).expect(401);
  await book(1, owner, max).expect(404);
  await book(1, owner, 0).expect(400);
  for (const value of [undefined, null, true, "2", 0, -1, 1.5, max + 1, [], {}]) {
    await book(value).expect(400);
  }
  await api.post(path).auth(owner, { type: "bearer" }).type("json").send("{").expect(400);
  await api.post(path).auth(owner, { type: "bearer" }).send({ tickets: 1, userId: 1 }).expect(400);
  expect((await book(4).expect(409)).body.error).toMatch(/seat/i);
  expect(await bookings()).toEqual([]);
  await inventory(3, []);
});

test("booking closes exactly at the event start", async () => {
  vi.setSystemTime(start.getTime() - 1);
  await book(1).expect(201);
  for (const offset of [0, 1]) {
    vi.setSystemTime(start.getTime() + offset);
    expect((await book(1).expect(409)).body.error).toMatch(/start/i);
  }
  await inventory(3, [1]);
});

// Hold the event until each HTTP request is visibly queued on a PostgreSQL lock.
// Enqueue in order so races exercise both orderings without wall-clock sleeps.
async function compete(requests: PromiseLike<Response>[], advance?: () => void) {
  const pending: Promise<Response>[] = [];
  let finished = false;
  let queued = 0;
  await gate.query("BEGIN");
  try {
    await gate.query('SELECT id FROM "Event" WHERE id = $1 FOR UPDATE', [eventId]);
    for (const req of requests) {
      pending.push(Promise.resolve(req).finally(() => { finished = true; }));
      const deadline = performance.now() + 3000;
      while (!finished) {
        await gate.query("SELECT pg_stat_clear_snapshot()");
        const result = await gate.query(`
          WITH RECURSIVE blocked(pid) AS (
            SELECT pg_backend_pid()
            UNION
            SELECT a.pid FROM pg_stat_activity a JOIN blocked b ON b.pid = ANY(pg_blocking_pids(a.pid))
            WHERE a.datname = current_database()
          )
          SELECT count(*)::int - 1 AS waiting FROM blocked
        `);
        if (result.rows[0].waiting >= pending.length) {
          queued = pending.length;
          break;
        }
        if (performance.now() > deadline) throw new Error("Database contenders did not queue");
      }
      if (finished) break;
    }
    advance?.();
  } finally {
    await gate.query("ROLLBACK");
    await Promise.allSettled(pending);
  }
  const responses = await Promise.all(pending);
  expect(queued, `blocked requests before release, HTTP results: ${responses.map((r) => r.status)}`).toBe(requests.length);
  return responses;
}

test.each([
  [1, 2, 1], [2, 4, 2], [4, 4, 4],
])("booking contention with %i seats and %i requests", async (capacity, demand, successes) => {
  await db.event.update({ where: { id: eventId }, data: { availableSeats: capacity } });
  const responses = await compete(Array.from({ length: demand }, (_, i) => book(1, i % 2 ? admin : owner)));
  expect(responses.filter((r) => r.status === 201)).toHaveLength(successes);
  expect(responses.filter((r) => r.status === 409)).toHaveLength(demand - successes);
  const rows = await bookings();
  expect(rows).toHaveLength(successes);
  expect(rows.every((r) => r.totalPaise === 19999n)).toBe(true);
  await inventory(capacity, Array(successes).fill(1));
});

test("booking and seat addition preserve both writes", async () => {
  const results = await compete([book(2), add(5)]);
  expect(results.map((r) => r.status)).toEqual([201, 200]);
  await inventory(8, [2]);
});

test.each([true, false])("booking locks a consistent price, change first = %s", async (changeFirst) => {
  const price = update({ ticketPricePaise: 200 });
  const results = await compete(changeFirst ? [price, book(2)] : [book(2), price]);
  expect(results.map((r) => r.status).sort()).toEqual([200, 201]);
  const [row] = await bookings();
  expect(row.unitPricePaise).toBe(changeFirst ? 200 : 19999);
  expect((await current()).ticketPricePaise).toBe(200);
  await inventory(3, [2]);
});

test("booking waiting for the event lock rechecks eligibility at the start", async () => {
  const [response] = await compete([book(1)], () => vi.setSystemTime(start));
  expect(response.status).toBe(409);
  await inventory(3, []);
});

// A sequence records that the trigger saw the first write even after rollback.
// DDL is confined to the verified test DB and the trigger only fires for this event.
async function failSecondWrite(operation: "insert" | "restore", send: () => PromiseLike<Response>) {
  const insert = operation === "insert";
  const target = insert ? 'INSERT ON "Booking"' : 'UPDATE ON "Event"';
  const column = insert ? 'NEW."eventId"' : 'NEW.id';
  const condition = insert
    ? '(SELECT "availableSeats" = 1 FROM "Event" WHERE id = NEW."eventId")'
    : 'EXISTS (SELECT FROM "Booking" WHERE "eventId" = NEW.id AND status = \'CANCELLED\')';
  const name = `probe_${eventId}`;
  await gate.query(`
    CREATE SEQUENCE ${name};
    CREATE FUNCTION ${name}() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN
      IF ${condition} THEN PERFORM nextval('${name}'); END IF;
      RAISE EXCEPTION 'test-only second write failure';
    END $$;
    CREATE TRIGGER ${name} BEFORE ${target}
      FOR EACH ROW WHEN (${column} = ${eventId}) EXECUTE FUNCTION ${name}();
  `);
  try {
    const result = await send();
    expect(result.status).toBe(500);
    expect(result.body).toEqual({ error: "Internal server error" });
    expect((await gate.query(`SELECT is_called FROM ${name}`)).rows[0].is_called).toBe(true);
  } finally {
    await gate.query(`DROP TRIGGER ${name} ON ${insert ? '"Booking"' : '"Event"'};
      DROP FUNCTION ${name}(); DROP SEQUENCE ${name};`);
  }
}

test("booking insertion failure rolls back the observed inventory deduction", async () => {
  await failSecondWrite("insert", () => book(2));
  expect(await bookings()).toEqual([]);
  await inventory(3, []);
});

test("seat additions reserve restoration headroom for confirmed tickets", async () => {
  await book(2).expect(201);
  await add(max - 3).expect(200);
  await add(1).expect(409);
  await inventory(max, [2]);
});

test("a simultaneous purchase cannot free headroom for an overflowing addition", async () => {
  await add(max - 3).expect(200);
  await book(1).expect(201);
  const results = await compete([book(2), add(1)]);
  expect(results.map((r) => r.status)).toEqual([201, 409]);
  await inventory(max, [1, 2]);
});

const cancel = (id: number, token = owner) =>
  api.post(`/api/bookings/${id}/cancel`).auth(token, { type: "bearer" });

test("cancel restores the entire original quantity once and preserves historical money", async () => {
  const original = (await book(2).expect(201)).body;
  await update({ ticketPricePaise: 8300 }).expect(200);
  await add(max - 3).expect(200);
  await cancel(original.id).expect(200, { ...original, status: "CANCELLED" });
  await cancel(original.id).expect(409);
  await inventory(max, []);
  expect(await bookings()).toEqual([{
    ...original, bookedAt: now, totalPaise: 39998n, status: "CANCELLED",
  }]);
});

test("cancel requires authentication and conceals other users' bookings even from admins", async () => {
  const mine = (await book(1).expect(201)).body;
  const theirs = (await book(1, admin).expect(201)).body;
  await api.post(`/api/bookings/${mine.id}/cancel`).expect(401);
  await cancel(0).expect(400);
  const missing = await cancel(max).expect(404);
  expect(missing.body.error).toMatch(/booking/i);
  await cancel(mine.id, admin).expect(404, missing.body);
  await cancel(theirs.id).expect(404, missing.body);
  await inventory(3, [1, 1]);
  await cancel(theirs.id, admin).expect(200);
  await inventory(3, [1]);
});

test("cancel refuses an event that starts before the lock is acquired or is past", async () => {
  const original = (await book(1).expect(201)).body;
  const [response] = await compete([cancel(original.id)], () => vi.setSystemTime(start));
  expect(response.status).toBe(409);
  vi.setSystemTime(start.getTime() + 1);
  await cancel(original.id).expect(409);
  await inventory(3, [1]);
});

test("concurrent cancellations restore seats once", async () => {
  const original = (await book(2).expect(201)).body;
  const results = await compete([cancel(original.id), cancel(original.id)]);
  expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
  expect((await bookings()).map((row) => row.status)).toEqual(["CANCELLED"]);
  await inventory(3, []);
});

test("cancel, purchase and seat addition serialize on the same event", async () => {
  const original = (await book(3).expect(201)).body;
  const results = await compete([cancel(original.id), book(2, admin), add(4)]);
  expect(results.map((r) => r.status)).toEqual([200, 201, 200]);
  expect((await bookings()).map((row) => row.status)).toEqual(["CANCELLED", "CONFIRMED"]);
  await inventory(7, [2]);
});

test("cancel rolls back a status change when seat restoration fails", async () => {
  const original = (await book(2).expect(201)).body;
  await failSecondWrite("restore", () => cancel(original.id));
  await inventory(3, [2]);
  expect((await bookings())[0].status).toBe("CONFIRMED");
});

const history = (token = owner) => api.get("/api/bookings/me").auth(token, { type: "bearer" });

test("history requires authentication and never accepts a user selector", async () => {
  await api.get("/api/bookings/me").expect(401);
  await history().expect(200, []);
  await book(1).expect(201);
  await history(admin).expect(200, []);
  await history(admin).query({ userId }).expect(400);
});

test("history scopes both statuses, retains original prices and orders by time then ID descending", async () => {
  const first = (await book(1).expect(201)).body;
  await cancel(first.id).expect(200);
  await update({ ticketPricePaise: 100 }).expect(200);
  const second = (await book(1).expect(201)).body;
  await book(1, admin).expect(201);
  vi.setSystemTime(now.getTime() + 1000);
  const latest = (await book(1).expect(201)).body;
  const { code, name, venue, category, startsAt } = details;
  const event = { code, name, venue, category, startsAt };
  await history().expect(200, [
    { ...latest, event },
    { ...second, event },
    { ...first, status: "CANCELLED", event },
  ]);
  const other = (await history(admin).expect(200)).body;
  expect(other).toHaveLength(1);
  expect(other[0].userId).not.toBe(userId);
});

const revisedStart = "2030-06-02T12:00:00.000Z";

test("rescheduling protects confirmed bookings but allows metadata, prices and changes after cancellation", async () => {
  const reservation = (await book(1).expect(201)).body;
  await update({ startsAt: revisedStart, name: "Rejected" }).expect(409);
  expect((await current()).name).toBe(details.name);
  await update({ name: "New name", ticketPricePaise: 1, startsAt: "2030-06-01T15:31:00+05:30" }).expect(200);
  expect((await current()).ticketPricePaise).toBe(1);
  expect((await bookings())[0].totalPaise).toBe(19999n);
  await cancel(reservation.id).expect(200);
  await update({ startsAt: revisedStart }).expect(200);
  expect((await current()).startsAt.toISOString()).toBe(revisedStart);
  expect((await bookings())[0].status).toBe("CANCELLED");
});

test.each([true, false])("rescheduling and booking respect lock order, booking first = %s", async (bookFirst) => {
  const move = update({ startsAt: revisedStart });
  const responses = await compete(bookFirst ? [book(1), move] : [move, book(1)]);
  expect(responses.map((r) => r.status)).toEqual(bookFirst ? [201, 409] : [200, 201]);
  expect((await current()).startsAt.toISOString()).toBe(bookFirst ? details.startsAt : revisedStart);
  await inventory(3, [1]);
});

test("deletion blocks confirmed reservations even with cancelled history", async () => {
  const first = (await book(1).expect(201)).body;
  await book(2).expect(201);
  await cancel(first.id).expect(200);
  await remove().expect(409);
  expect(await bookings()).toHaveLength(2);
  await inventory(3, [2]);
});

test("deletion archives cancelled-only history, reserves its code and closes every event operation", async () => {
  const first = (await book(2).expect(201)).body;
  await cancel(first.id).expect(200);
  const before = (await history().expect(200)).body;
  await remove().expect(204);
  for (const path of ["/api/events", "/api/events/search?name=show"]) {
    await api.get(path).auth(owner, { type: "bearer" }).expect(200, []);
  }
  await book(1).expect(404);
  await update({ name: "New title" }).expect(404);
  await add(1).expect(404);
  await remove().expect(404);
  await cancel(first.id).expect(409);
  await api.post("/api/events").auth(admin, { type: "bearer" })
    .send({ ...details, availableSeats: 1 }).expect(409);
  await history().expect(200, before);
  await inventory(3, []);
});

test.each([true, false])("deletion competes with a first booking, booking first = %s", async (bookFirst) => {
  const results = await compete(bookFirst ? [book(1), remove()] : [remove(), book(1)]);
  expect(results.map((r) => r.status)).toEqual(bookFirst ? [201, 409] : [204, 404]);
  if (bookFirst) {
    await inventory(3, [1]);
  } else {
    expect(await db.event.findUnique({ where: { id: eventId } })).toBeNull();
    expect(await bookings()).toEqual([]);
  }
});
