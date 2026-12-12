import { existsSync } from "node:fs";
import { PrismaPg } from "@prisma/adapter-pg";
import { argon2id, hash } from "argon2";
import express, { type ErrorRequestHandler } from "express";
import { z } from "zod";
import { Prisma, PrismaClient } from "./generated/prisma/client.js";

function developmentDatabase() {
  if (process.env.NODE_ENV === "test" || process.env.VITEST) {
    throw new Error("Tests must supply an isolated database");
  }
  if (existsSync(".env")) process.loadEnvFile();
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) throw new Error("Missing DATABASE_URL");
  return new PrismaClient({ adapter: new PrismaPg({ connectionString }) });
}

const registration = z.strictObject({
  email: z.string().trim().toLowerCase().pipe(z.email()),
  password: z.string().min(8),
});

export function createApp(db = developmentDatabase()) {
  const secret = process.env.JWT_SECRET;
  if (!secret || !/^[a-f0-9]{64}$/i.test(secret)) {
    throw new Error("JWT_SECRET must encode 32 random bytes as 64 hex characters");
  }
  const app = express();

  app.post("/api/auth/register", express.json(), async (req, res) => {
    const result = registration.safeParse(req.body);
    if (!result.success) {
      return res.status(400).json({ error: "Invalid registration details" });
    }

    const { email, password } = result.data;
    const passwordHash = await hash(password, { type: argon2id });
    try {
      const user = await db.user.create({
        data: { email, passwordHash, role: "USER" },
        select: { id: true, email: true, role: true },
      });
      return res.status(201).json(user);
    } catch (error) {
      // Email is the only unique field supplied by this insert.
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
        return res.status(409).json({ error: "Email already registered" });
      }
      throw error;
    }
  });

  const handleError: ErrorRequestHandler = (error, _req, res, _next) => {
    if (error.type === "entity.parse.failed") {
      return res.status(400).json({ error: "Invalid JSON" });
    }
    return res.status(500).json({ error: "Registration failed" });
  };
  app.use(handleError);
  return app;
}
