import { randomBytes, randomUUID } from "node:crypto";
import { verify } from "argon2";
import request from "supertest";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { createApp } from "../src/app.js";
import { openTestDatabase } from "./database.js";

beforeEach(() => {
  vi.stubEnv("JWT_SECRET", randomBytes(32).toString("hex"));
});
afterEach(() => { vi.unstubAllEnvs(); });

test("registers an ordinary user with a protected password and returns only public fields", async () => {
  const { db, email, cleanup } = await openTestDatabase();
  const password = randomUUID();

  try {
    const app = createApp(db);
    const response = await request(app)
      .post("/api/auth/register")
      .send({ email: `  ${email.toUpperCase()}  `, password });

    expect(response.status).toBe(201);
    expect(response.body).toStrictEqual({
      id: expect.any(Number),
      email,
      role: "USER",
    });

    const users = await db.user.findMany({ where: { email } });
    expect(users).toHaveLength(1);
    const [user] = users;
    expect(user.id).toBe(response.body.id);
    expect(user.email).toBe(email);
    expect(user.role).toBe("USER");
    expect(user.passwordHash).toMatch(/^\$argon2id\$/);
    expect(await verify(user.passwordHash, password)).toBe(true);
  } finally {
    await cleanup();
  }
});

test.each(["sequential", "concurrent"])("%s duplicate registration preserves one account", async (mode) => {
  const { db, email, cleanup } = await openTestDatabase();
  try {
    const app = createApp(db);
    const register = (address: string) =>
      request(app).post("/api/auth/register").send({ email: address, password: randomUUID() });
    const variant = `  ${email.toUpperCase()}  `;
    const responses = mode === "concurrent"
      ? await Promise.all([register(email), register(variant)])
      : [await register(email), await register(variant)];

    expect(responses.map((r) => r.status).sort()).toEqual([201, 409]);
    expect(responses.find((r) => r.status === 409)?.body).toEqual({
      error: "Email already registered",
    });
    const users = await db.user.findMany({ where: { email }, select: { id: true, email: true } });
    expect(users).toEqual([
      { id: responses.find((r) => r.status === 201)?.body.id, email },
    ]);
  } finally {
    await cleanup();
  }
});

test.each([
  ["missing email", (_email: string) => ({ password: randomUUID() })],
  ["missing password", (email: string) => ({ email })],
  ["invalid email", (email: string) => ({ email: email.replace("@", ""), password: randomUUID() })],
  ["short password", (email: string) => ({ email, password: randomUUID().slice(0, 7) })],
  ["admin injection", (email: string) => ({ email, password: randomUUID(), role: "ADMIN" })],
  ["unexpected field", (email: string) => ({ email, password: randomUUID(), extra: true })],
  ["malformed JSON", (email: string) => `{"email":"${email}",`],
] as const)("rejects %s without creating a user", async (_, payload) => {
  const { db, email, cleanup } = await openTestDatabase();
  try {
    const app = createApp(db);
    const response = await request(app).post("/api/auth/register")
      .type("json").send(payload(email));
    expect(response.status).toBe(400);
    expect(await db.user.count({ where: { email: { in: [email, email.replace("@", ""), ""] } } })).toBe(0);
  } finally {
    await cleanup();
  }
});

test("accepts an eight-character password", async () => {
  const { db, email, cleanup } = await openTestDatabase();
  try {
    const app = createApp(db);
    await request(app).post("/api/auth/register")
      .send({ email, password: randomUUID().slice(0, 8) }).expect(201);
  } finally {
    await cleanup();
  }
});

test("tests cannot start the app with the default development connection", () => {
  expect(() => createApp()).toThrow("Tests must supply an isolated database");
});

test("JSON parser rejects oversized and unsupported bodies as safe client errors", async () => {
  const { db, cleanup, email } = await openTestDatabase();
  try {
    const app = createApp(db);
    await request(app).post("/api/auth/register").send({ email, password: "x".repeat(110000) })
      .expect(413, { error: "Request body too large" });
    await request(app).post("/api/auth/login").set("Content-Type", "application/json; charset=iso-8859-1")
      .send("{}").expect(415, { error: "Unsupported encoding" });
    expect(await db.user.count({ where: { email } })).toBe(0);
  } finally {
    await cleanup();
  }
});
