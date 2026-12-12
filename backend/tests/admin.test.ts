import { randomUUID } from "node:crypto";
import { verify } from "argon2";
import { expect, test } from "vitest";
import { createAccount, credentials } from "../src/accounts.js";
import { openTestDatabase } from "./database.js";

test("local provisioning creates a password-protected admin and never replaces an account", async () => {
  const { db, email, cleanup } = await openTestDatabase();
  try {
    const input = credentials.parse({ email: email.toUpperCase(), password: randomUUID() });
    const account = { ...input, role: "ADMIN" as const };
    await createAccount(db, account);
    const admin = await db.user.findUniqueOrThrow({ where: { email } });
    expect(admin.role).toBe("ADMIN");
    expect(await verify(admin.passwordHash, input.password)).toBe(true);
    await expect(createAccount(db, account)).rejects.toMatchObject({ code: "P2002" });
  } finally {
    await cleanup();
  }
});
