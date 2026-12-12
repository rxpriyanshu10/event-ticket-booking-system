import { randomBytes, randomUUID } from "node:crypto";
import { jwtVerify } from "jose";
import request from "supertest";
import { test, expect, vi } from "vitest";
import { createApp } from "../src/app.js";
import { openTestDatabase } from "./database.js";

test.each([undefined, "short"])("rejects absent or weak JWT configuration (%s)", async (secret) => {
  const { db, cleanup } = await openTestDatabase();
  try {
    vi.stubEnv("JWT_SECRET", secret);
    expect(() => createApp(db)).toThrow(/JWT_SECRET/);
  } finally {
    vi.unstubAllEnvs();
    await cleanup();
  }
});

test("login verifies the password and issues a one-hour token for the registered user", async () => {
  const { db, email, cleanup } = await openTestDatabase();
  const key = randomBytes(32);
  const password = randomUUID();
  try {
    vi.stubEnv("JWT_SECRET", key.toString("hex"));
    const app = createApp(db);
    const registered = await request(app).post("/api/auth/register")
      .send({ email, password }).expect(201);
    const response = await request(app).post("/api/auth/login")
      .send({ email: `  ${email.toUpperCase()} `, password });

    expect(response.status).toBe(200);
    expect(response.body).toStrictEqual({ token: expect.any(String) });
    const { payload } = await jwtVerify(response.body.token, key, { algorithms: ["HS256"] });
    expect(payload).toStrictEqual({
      sub: String(registered.body.id),
      iat: expect.any(Number),
      exp: expect.any(Number),
    });
    expect(payload.exp).toBe(Number(payload.iat) + 3600);
  } finally {
    vi.unstubAllEnvs();
    await cleanup();
  }
});

test("incorrect passwords and unknown accounts produce the same 401", async () => {
  const { db, email, cleanup } = await openTestDatabase();
  try {
    vi.stubEnv("JWT_SECRET", randomBytes(32).toString("hex"));
    const app = createApp(db);
    const login = () => request(app).post("/api/auth/login").send({ email, password: randomUUID() });
    const unknown = await login();
    await request(app).post("/api/auth/register").send({ email, password: randomUUID() }).expect(201);
    const incorrect = await login();

    for (const response of [unknown, incorrect]) {
      expect(response.status).toBe(401);
      expect(response.body).toStrictEqual({ error: "Invalid email or password" });
    }
  } finally {
    vi.unstubAllEnvs();
    await cleanup();
  }
});
