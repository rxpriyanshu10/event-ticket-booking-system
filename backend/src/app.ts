import { existsSync } from "node:fs";
import { PrismaPg } from "@prisma/adapter-pg";
import { authRoutes } from "./auth.js";
import express, { type ErrorRequestHandler } from "express";
import { PrismaClient } from "./generated/prisma/client.js";
import { authenticate } from "./authenticate.js";
import { eventRoutes } from "./events.js";
import { bookingRoutes } from "./bookings.js";

function developmentDatabase() {
  if (process.env.NODE_ENV === "test" || process.env.VITEST) {
    throw new Error("Tests must supply an isolated database");
  }
  if (existsSync(".env")) process.loadEnvFile();
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) throw new Error("Missing DATABASE_URL");
  return new PrismaClient({ adapter: new PrismaPg({ connectionString }) });
}

export function createApp(db = developmentDatabase()) {
  const secret = process.env.JWT_SECRET;
  if (!secret || !/^[a-f0-9]{64}$/i.test(secret)) {
    throw new Error("JWT_SECRET must encode 32 random bytes as 64 hex characters");
  }
  const key = Buffer.from(secret, "hex");
  const app = express();

  app.use("/api", (_req, res, next) => {
    res.set("Cache-Control", "no-store");
    res.set("X-Content-Type-Options", "nosniff");
    next();
  });
  app.use("/api/auth", authRoutes(db, key));

  // Register protected API routes after this boundary.
  app.use("/api", authenticate(key));
  app.get("/api/auth/me", async (_req, res) => {
    const user = await db.user.findUnique({
      where: { id: res.locals.userId },
      select: { id: true, email: true, role: true },
    });
    if (!user) return res.status(401).json({ error: "Unauthorized" });
    return res.json(user);
  });
  app.use("/api/events", eventRoutes(db));
  app.use("/api", bookingRoutes(db));

  const handleError: ErrorRequestHandler = (error, _req, res, _next) => {
    if (error.type === "entity.too.large") {
      return res.status(413).json({ error: "Request body too large" });
    }
    if (error.type === "charset.unsupported" || error.type === "encoding.unsupported") {
      return res.status(415).json({ error: "Unsupported encoding" });
    }
    if (error.type === "entity.parse.failed") {
      return res.status(400).json({ error: "Invalid JSON" });
    }
    return res.status(500).json({ error: "Internal server error" });
  };
  app.use(handleError);
  return app;
}
