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
    .toEqual({ ...response.body, startsAt: new Date(body.startsAt) });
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
