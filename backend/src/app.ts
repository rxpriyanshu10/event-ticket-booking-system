import { existsSync } from "node:fs";
import { PrismaPg } from "@prisma/adapter-pg";
import { argon2id, hash, verify } from "argon2";
import { SignJWT } from "jose";
import express, { type ErrorRequestHandler } from "express";
import { z } from "zod";
import { Prisma, PrismaClient } from "./generated/prisma/client.js";
import { authenticate } from "./authenticate.js";

function developmentDatabase() {
  if (process.env.NODE_ENV === "test" || process.env.VITEST) {
    throw new Error("Tests must supply an isolated database");
  }
  if (existsSync(".env")) process.loadEnvFile();
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) throw new Error("Missing DATABASE_URL");
  return new PrismaClient({ adapter: new PrismaPg({ connectionString }) });
}

const credentials = z.strictObject({
  email: z.string().trim().toLowerCase().pipe(z.email()),
  password: z.string().min(8),
});

export function createApp(db = developmentDatabase()) {
  const secret = process.env.JWT_SECRET;
  if (!secret || !/^[a-f0-9]{64}$/i.test(secret)) {
    throw new Error("JWT_SECRET must encode 32 random bytes as 64 hex characters");
  }
  const key = Buffer.from(secret, "hex");
  const app = express();

  app.post("/api/auth/register", express.json(), async (req, res) => {
    const result = credentials.safeParse(req.body);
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

  app.post("/api/auth/login", express.json(), async (req, res) => {
    const result = credentials.safeParse(req.body);
    if (!result.success) {
      return res.status(400).json({ error: "Invalid login details" });
    }
    const { email, password } = result.data;
    const user = await db.user.findUnique({
      where: { email },
      select: { id: true, passwordHash: true },
    });
    if (!user || !(await verify(user.passwordHash, password))) {
      return res.status(401).json({ error: "Invalid email or password" });
    }

    const token = await new SignJWT()
      .setProtectedHeader({ alg: "HS256" })
      .setSubject(String(user.id))
      .setIssuedAt()
      .setExpirationTime("1h")
      .sign(key);
    return res.json({ token });
  });

  // Register protected API routes after this boundary.
  app.use("/api", authenticate(key));

  const handleError: ErrorRequestHandler = (error, _req, res, _next) => {
    if (error.type === "entity.parse.failed") {
      return res.status(400).json({ error: "Invalid JSON" });
    }
    return res.status(500).json({ error: "Internal server error" });
  };
  app.use(handleError);
  return app;
}
