import { argon2id, hash } from "argon2";
import { z } from "zod";
import type { PrismaClient } from "./generated/prisma/client.js";

export const credentials = z.strictObject({
  email: z.string().trim().toLowerCase().pipe(z.email()),
  password: z.string().min(8),
});

export async function createAccount(db: PrismaClient, input: z.infer<typeof credentials>) {
  const passwordHash = await hash(input.password, { type: argon2id });
  return db.user.create({
    data: { email: input.email, passwordHash, role: "USER" },
    select: { id: true, email: true, role: true },
  });
}
