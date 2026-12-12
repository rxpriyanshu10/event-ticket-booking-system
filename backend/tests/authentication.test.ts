import { randomBytes, randomUUID } from "node:crypto";
import { SignJWT } from "jose";
import request from "supertest";
import { expect, test, vi } from "vitest";
import { createApp } from "../src/app.js";
import { openTestDatabase } from "./database.js";

async function protectedApp() {
  const { db, email, cleanup } = await openTestDatabase();
  const key = randomBytes(32);
  vi.stubEnv("JWT_SECRET", key.toString("hex"));
  const app = createApp(db);
  app.get("/api/private", (_req, res) => {
    res.json({ userId: res.locals.userId });
  });
  return { app, db, email, key, cleanup };
}

test("a bearer token from login establishes the registered user's identity", async () => {
  const { app, email, cleanup } = await protectedApp();
  try {
    const credentials = { email, password: randomUUID() };
    const user = await request(app).post("/api/auth/register").send(credentials).expect(201);
    const login = await request(app).post("/api/auth/login").send(credentials).expect(200);
    const response = await request(app).get("/api/private")
      .set("Authorization", `Bearer ${login.body.token}`).expect(200);
    expect(response.body).toEqual({ userId: user.body.id });
  } finally {
    vi.unstubAllEnvs();
    await cleanup();
  }
});

test.each([
  "missing", "wrong scheme", "malformed", "invalid signature", "expired",
  "wrong algorithm", "missing expiration", "invalid subject",
])("rejects a bearer request with %s", async (scenario) => {
  const { app, key, cleanup } = await protectedApp();
  try {
    const jwt = new SignJWT()
      .setProtectedHeader({ alg: scenario === "wrong algorithm" ? "HS384" : "HS256" })
      .setSubject(scenario === "invalid subject" ? "abc" : "1")
      .setIssuedAt();
    if (scenario !== "missing expiration") {
      jwt.setExpirationTime(scenario === "expired" ? 1 : "1h");
    }
    const token = await jwt.sign(scenario === "invalid signature" ? randomBytes(32) : key);
    const req = request(app).get("/api/private");
    if (scenario !== "missing") {
      const scheme = scenario === "wrong scheme" ? "Basic" : "Bearer";
      req.set("Authorization", `${scheme} ${scenario === "malformed" ? "bad" : token}`);
    }
    const response = await req;
    expect(response.status).toBe(401);
    expect(response.body).toEqual({ error: "Unauthorized" });
  } finally {
    vi.unstubAllEnvs();
    await cleanup();
  }
});

test("me returns only the current public identity and rejects missing accounts", async () => {
  const { app, db, email, cleanup } = await protectedApp();
  try {
    await request(app).get("/api/auth/me").expect(401);
    const credentials = { email, password: randomUUID() };
    const { body: user } = await request(app).post("/api/auth/register").send(credentials).expect(201);
    const login = await request(app).post("/api/auth/login").send(credentials).expect(200);
    const me = () => request(app).get("/api/auth/me")
      .set("Authorization", `Bearer ${login.body.token}`);
    await me().expect(200, { id: user.id, email, role: "USER" });
    await db.user.update({ where: { email }, data: { role: "ADMIN" } });
    await me().expect(200, { id: user.id, email, role: "ADMIN" });
    await db.user.delete({ where: { email } });
    await me().expect(401);
  } finally {
    vi.unstubAllEnvs();
    await cleanup();
  }
});

test("token, private history and authentication errors forbid caching and content sniffing", async () => {
  const { app, email, cleanup } = await protectedApp();
  try {
    const credentials = { email, password: randomUUID() };
    await request(app).post("/api/auth/register").send(credentials).expect(201);
    const login = await request(app).post("/api/auth/login").send(credentials).expect(200);
    const history = await request(app).get("/api/bookings/me")
      .set("Authorization", `Bearer ${login.body.token}`).expect(200);
    const rejection = await request(app).get("/api/auth/me").expect(401);
    for (const response of [login, history, rejection]) {
      expect(response.headers["cache-control"]).toBe("no-store");
      expect(response.headers["x-content-type-options"]).toBe("nosniff");
    }
  } finally {
    vi.unstubAllEnvs();
    await cleanup();
  }
});
