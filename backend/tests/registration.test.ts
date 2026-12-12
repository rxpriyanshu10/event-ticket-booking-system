import { randomUUID } from "node:crypto";
import { verify } from "argon2";
import request from "supertest";
import { expect, test } from "vitest";
import { app } from "../src/app.js";
import { openTestDatabase } from "./database.js";

test("registers an ordinary user with a protected password and returns only public fields", async () => {
  const { db, email, cleanup } = await openTestDatabase();
  const password = randomUUID();

  try {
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
  const register = (address: string) =>
    request(app).post("/api/auth/register").send({ email: address, password: randomUUID() });

  try {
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
