import { randomBytes } from "node:crypto";
import { SignJWT } from "jose";
import { Client } from "pg";
import request from "supertest";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { createApp } from "../src/app.js";
import { openTestDatabase } from "./database.js";

const now = "2030-01-01T00:00:00.000Z";
const max = 2_147_483_647;
let fixture: Awaited<ReturnType<typeof openTestDatabase>>;
let lock: Client;
let api: ReturnType<typeof request>;
let token: string;
let userId: number;

function event(suffix = "SHOW") {
  return {
    code: fixture.eventPrefix + suffix,
    name: "Winter Show",
    venue: "Blue Hall",
    category: "Music",
    startsAt: "2030-01-02T10:00:00.000Z",
    ticketPricePaise: 19999,
    availableSeats: 30,
  };
}

beforeEach(async () => {
  fixture = await openTestDatabase();
  // Collection assertions share the test database. Coordinate only event fixtures.
  lock = new Client({ connectionString: process.env.TEST_DATABASE_URL });
  await lock.connect();
  await lock.query("SELECT pg_advisory_lock(418192)");
  vi.setSystemTime(new Date(now));
  const key = randomBytes(32);
  vi.stubEnv("JWT_SECRET", key.toString("hex"));
  api = request(createApp(fixture.db));
  const user = await fixture.db.user.create({
    data: { email: fixture.email, passwordHash: "disabled", role: "ADMIN" },
  });
  userId = user.id;
  token = await new SignJWT({ role: "ADMIN" }).setProtectedHeader({ alg: "HS256" })
    .setSubject(String(userId)).setExpirationTime("1h").sign(key);
});

afterEach(async () => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  try {
    await fixture.cleanup();
  } finally {
    await lock.end();
  }
});

const create = (body: object) => api.post("/api/events").auth(token, { type: "bearer" }).send(body);

test("creates an event and stores the normalized code and UTC instant", async () => {
  const body = event();
  const response = await create({
    ...body, code: ` ${body.code.toLowerCase()} `, startsAt: "2030-01-02T15:30:00+05:30",
  });
  expect(response.status).toBe(201);
  expect(response.body).toEqual({ ...body, id: expect.any(Number) });
  expect(await fixture.db.event.findUnique({ where: { code: body.code } }))
    .toEqual({ ...response.body, startsAt: new Date(body.startsAt), deletedAt: null });
});

test("creation requires a token and a current admin role despite an ADMIN claim", async () => {
  await api.post("/api/events").send(event()).expect(401);
  await fixture.db.user.update({ where: { id: userId }, data: { role: "USER" } });
  await create(event()).expect(403);
  expect(await fixture.db.event.count({ where: { code: event().code } })).toBe(0);
});

test("free, sold-out events are valid", async () => {
  await create({ ...event(), ticketPricePaise: 0, availableSeats: 0 }).expect(201);
});

test("accepts the maximum supported price and inventory", async () => {
  await create({ ...event(), ticketPricePaise: max, availableSeats: max }).expect(201);
});

test.each(["name", "venue", "category", "code", "startsAt", "ticketPricePaise", "availableSeats"])(
  "rejects a missing %s", async (field) => {
    await create({ ...event(), [field]: undefined }).expect(400);
  },
);

test.each([
  ["category", "  "], ["name", ""], ["venue", "  "], ["code", " "],
  ["startsAt", now], ["startsAt", "2029-12-30T10:00:00Z"],
  ["startsAt", "2030-01-02T10:00:00"], ["startsAt", "2030-02-30T10:00:00Z"],
  ["availableSeats", -1], ["availableSeats", 1.5], ["availableSeats", max + 1],
  ["ticketPricePaise", -1], ["ticketPricePaise", 1.5], ["ticketPricePaise", "100"],
  ["ticketPricePaise", max + 1],
] as const)("rejects invalid %s = %s", async (field, value) => {
  const response = await create({ ...event(), [field]: value });
  expect(response.status).toBe(400);
  expect(response.body.error).toContain(field);
  expect(await fixture.db.event.count({ where: { code: event().code } })).toBe(0);
});

test.each(["sequential", "concurrent"])("%s normalized code conflict", async (mode) => {
  const variant = { ...event(), code: ` ${event().code.toLowerCase()} ` };
  const responses = mode === "concurrent"
    ? await Promise.all([create(event()), create(variant)])
    : [await create(event()), await create(variant)];
  expect(responses.map((r) => r.status).sort()).toEqual([201, 409]);
  expect(responses.find((r) => r.status === 409)?.body.error).toMatch(/code/i);
  expect(await fixture.db.event.count({ where: { code: event().code } })).toBe(1);
});

async function ordinaryUser() {
  await fixture.db.user.update({ where: { id: userId }, data: { role: "USER" } });
}

const list = () => api.get("/api/events").auth(token, { type: "bearer" });

test("listing requires authentication and an empty collection returns 200", async () => {
  await api.get("/api/events").expect(401);
  await ordinaryUser();
  await list().expect(200, []);
});

test("listing includes only future events, even sold out, ordered by instant then ID", async () => {
  const late = (await create(event("LATE")).expect(201)).body;
  const first = (await create({ ...event("Z"), startsAt: "2030-01-01T00:30:00.001Z", availableSeats: 0 }).expect(201)).body;
  const second = (await create({ ...event("A"), startsAt: first.startsAt }).expect(201)).body;
  await create({ ...event("STARTED"), startsAt: "2030-01-01T00:30:00Z" }).expect(201);
  await create({ ...event("PAST"), startsAt: "2030-01-01T00:29:59Z" }).expect(201);
  vi.setSystemTime(new Date("2030-01-01T00:30:00Z"));
  await ordinaryUser();
  await list().expect(200, [first, second, late]);
});

const search = (query: object) =>
  api.get("/api/events/search").auth(token, { type: "bearer" }).query(query);

test("search requires authentication and shares listing boundaries and ordering", async () => {
  await api.get("/api/events/search").expect(401);
  const future = (await create({ ...event(), availableSeats: 0 }).expect(201)).body;
  await create({ ...event("PAST"), startsAt: "2030-01-01T00:01:00Z" }).expect(201);
  await create({ ...event("STARTED"), startsAt: "2030-01-01T00:02:00Z" }).expect(201);
  vi.setSystemTime(new Date("2030-01-01T00:02:00Z"));
  await ordinaryUser();
  await search({}).expect(200, [future]);
  await search({ name: "winter" }).expect(200, [future]);
});

test("search combines literal name and venue fragments with exact category regardless of case", async () => {
  const match = (await create({ ...event(), name: "Winter 50%_Show" }).expect(201)).body;
  await create({ ...event("NAME"), name: "Summer" }).expect(201);
  await create({ ...event("VENUE"), venue: "Garden" }).expect(201);
  await create({ ...event("CATEGORY"), category: "Music Fest" }).expect(201);
  await search({ name: "iNTe", venue: "UE h", category: "mUsIc" }).expect(200, [match]);
  await search({ name: "%_" }).expect(200, [match]);
  await search({ category: "mus" }).expect(200, []);
  await search({ name: "winter", maxPricePaise: 0 }).expect(200, []);
});

test("search price bounds include both endpoints and work individually", async () => {
  const free = (await create({ ...event("F"), ticketPricePaise: 0 }).expect(201)).body;
  const full = (await create(event()).expect(201)).body;
  await search({ minPricePaise: 19999 }).expect(200, [full]);
  await search({ maxPricePaise: 0 }).expect(200, [free]);
  await search({ minPricePaise: 0, maxPricePaise: 19999 }).expect(200, [free, full]);
});

test("search uses inclusive India calendar days with individual bounds", async () => {
  const rows = [];
  for (const [i, startsAt] of [
    "2030-01-01T18:29:59.999Z", "2030-01-01T18:30:00Z",
    "2030-01-02T18:29:59.999Z", "2030-01-02T18:30:00Z",
  ].entries()) {
    rows.push((await create({ ...event(String(i)), startsAt }).expect(201)).body);
  }
  const day = "2030-01-02";
  await search({ startDate: day, endDate: day }).expect(200, rows.slice(1, 3));
  await search({ startDate: day }).expect(200, rows.slice(1));
  await search({ endDate: day }).expect(200, rows.slice(0, 3));
});

test.each([
  { minPricePaise: 101, maxPricePaise: 100 },
  { startDate: "2030-01-03", endDate: "2030-01-02" },
  { endDate: "2030-02-30" },
  { minPricePaise: -1 },
  { maxPricePaise: max + 1 },
  { minPricePaise: "1.5" },
])("search rejects invalid filters %j", async (query) => {
  await search(query).expect(400);
});

function metadata() {
  const { availableSeats, ...details } = event();
  return details;
}

const update = (id: number, body: object) =>
  api.put(`/api/events/${id}`).auth(token, { type: "bearer" }).send(body);

test("PUT replaces all metadata, retains its own code and preserves inventory", async () => {
  const { id } = (await create(event()).expect(201)).body;
  const changes = {
    ...metadata(), name: "Summer", venue: "Red Hall", category: "Drama",
    startsAt: "2030-02-01T00:00:00.000Z", ticketPricePaise: 0,
  };
  await update(id, changes).expect(200, { ...changes, id, availableSeats: 30 });
  const next = { ...changes, code: event("NEXT").code, ticketPricePaise: 22500 };
  await update(id, { ...next, code: next.code.toLowerCase() }).expect(200);
  await list().expect(200, [{ ...next, id, availableSeats: 30 }]);
});

test("PUT conflicts leave the original event intact", async () => {
  const original = (await create(event()).expect(201)).body;
  const other = (await create(event("OTHER")).expect(201)).body;
  const response = await update(original.id, { ...metadata(), code: other.code.toLowerCase() });
  expect(response.status).toBe(409);
  expect(response.body.error).toMatch(/code/i);
  await list().expect(200, [original, other]);
});

test("PUT rejects inventory writes, missing fields, invalid prices and past starts", async () => {
  const original = (await create(event()).expect(201)).body;
  for (const change of [
    { availableSeats: 42 }, { venue: undefined }, { ticketPricePaise: -1 }, { startsAt: now },
  ]) {
    await update(original.id, { ...metadata(), ...change }).expect(400);
  }
  await list().expect(200, [original]);
});

test("PUT distinguishes missing and invalid IDs", async () => {
  await update(max, metadata()).expect(404, { error: "Event not found" });
  await update(max + 1, metadata()).expect(400);
});

test("PUT requires a current admin", async () => {
  const original = (await create(event()).expect(201)).body;
  await api.put(`/api/events/${original.id}`).send(metadata()).expect(401);
  await ordinaryUser();
  await update(original.id, { ...metadata(), name: "Changed" }).expect(403);
  await list().expect(200, [original]);
});

const remove = (id: number) => api.delete(`/api/events/${id}`).auth(token, { type: "bearer" });

test("DELETE removes the event from storage, listing and search", async () => {
  const { id } = (await create(event()).expect(201)).body;
  await remove(id).expect(204, "");
  expect(await fixture.db.event.findUnique({ where: { id } })).toBeNull();
  await list().expect(200, []);
  await search({ name: "Winter" }).expect(200, []);
  await remove(id).expect(404, { error: "Event not found" });
  await remove(-1).expect(400);
});

test("DELETE requires a current admin", async () => {
  const original = (await create(event()).expect(201)).body;
  await api.delete(`/api/events/${original.id}`).expect(401);
  await ordinaryUser();
  await remove(original.id).expect(403);
  await list().expect(200, [original]);
});

const addSeats = (id: number, seats: unknown) => api.post(`/api/events/${id}/add-seats`)
  .auth(token, { type: "bearer" }).send({ seats });

test("add-seats returns updated inventory and preserves concurrent increments", async () => {
  const original = (await create({ ...event(), availableSeats: 0 }).expect(201)).body;
  await addSeats(original.id, 1).expect(200, { ...original, availableSeats: 1 });
  const responses = await Promise.all([2, 3, 4, 5].map((n) => addSeats(original.id, n)));
  expect(responses.map((r) => r.status)).toEqual([200, 200, 200, 200]);
  await list().expect(200, [{ ...original, availableSeats: 15 }]);
});

test("add-seats rejects invalid input and preserves inventory", async () => {
  const original = (await create(event()).expect(201)).body;
  for (const seats of [0, -1, 0.5, "3", null, undefined, true, max + 1]) {
    await addSeats(original.id, seats).expect(400);
  }
  await list().expect(200, [original]);
});

test("add-seats guards the integer limit across concurrent writers", async () => {
  const original = (await create({ ...event(), availableSeats: max - 1 }).expect(201)).body;
  const responses = await Promise.all([addSeats(original.id, 1), addSeats(original.id, 1)]);
  expect(responses.map((r) => r.status).sort()).toEqual([200, 409]);
  await addSeats(original.id, 1).expect(409);
  await list().expect(200, [{ ...original, availableSeats: max }]);
});

test("add-seats distinguishes missing and invalid IDs", async () => {
  await addSeats(max, 1).expect(404, { error: "Event not found" });
  await addSeats(0, 1).expect(400);
});

test("add-seats requires current admin privileges", async () => {
  const original = (await create(event()).expect(201)).body;
  await api.post(`/api/events/${original.id}/add-seats`).send({ seats: 1 }).expect(401);
  await ordinaryUser();
  await addSeats(original.id, 1).expect(403);
  await list().expect(200, [original]);
});
