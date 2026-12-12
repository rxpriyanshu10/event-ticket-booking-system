import { existsSync } from "node:fs";
import { PrismaPg } from "@prisma/adapter-pg";
import { argon2id, hash } from "argon2";
import express, { type ErrorRequestHandler } from "express";
import { z } from "zod";
import { PrismaClient } from "./generated/prisma/client.js";

if (existsSync(".env")) process.loadEnvFile();
const connectionString = process.env.NODE_ENV === "test"
  ? process.env.TEST_DATABASE_URL
  : process.env.DATABASE_URL;
if (!connectionString) throw new Error("Missing database connection");

const db = new PrismaClient({ adapter: new PrismaPg({ connectionString }) });
const registration = z.strictObject({
  email: z.string().trim().toLowerCase().pipe(z.email()),
  password: z.string().min(8),
});

export const app = express();

app.post("/api/auth/register", express.json(), async (req, res) => {
  const result = registration.safeParse(req.body);
  if (!result.success) {
    return res.status(400).json({ error: "Invalid registration details" });
  }

  const { email, password } = result.data;
  const passwordHash = await hash(password, { type: argon2id });
  const user = await db.user.create({
    data: { email, passwordHash, role: "USER" },
    select: { id: true, email: true, role: true },
  });
  return res.status(201).json(user);
});

const handleError: ErrorRequestHandler = (error, _req, res, _next) => {
  if (error.type === "entity.parse.failed") {
    return res.status(400).json({ error: "Invalid JSON" });
  }
  return res.status(500).json({ error: "Registration failed" });
};
app.use(handleError);
