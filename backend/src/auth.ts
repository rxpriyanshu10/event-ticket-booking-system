import { verify } from "argon2";
import express from "express";
import { SignJWT } from "jose";
import { Prisma, type PrismaClient } from "./generated/prisma/client.js";
import { createAccount, credentials } from "./accounts.js";

export function authRoutes(db: PrismaClient, key: Uint8Array) {
  const router = express.Router();
  router.post("/register", express.json(), async (req, res) => {
    const result = credentials.safeParse(req.body);
    if (!result.success) {
      return res.status(400).json({ error: "Invalid registration details" });
    }

    try {
      const user = await createAccount(db, { ...result.data, role: "USER" });
      return res.status(201).json(user);
    } catch (error) {
      // Email is the only unique field supplied by this insert.
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
        return res.status(409).json({ error: "Email already registered" });
      }
      throw error;
    }
  });

  router.post("/login", express.json(), async (req, res) => {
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
  return router;
}
