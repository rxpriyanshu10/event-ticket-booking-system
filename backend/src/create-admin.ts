import { PrismaPg } from "@prisma/adapter-pg";
import { createAccount, credentials } from "./accounts.js";
import { PrismaClient } from "./generated/prisma/client.js";

async function main() {
  const connectionString = process.env.DATABASE_URL;
  const input = credentials.safeParse({
    email: process.env.ADMIN_EMAIL,
    password: process.env.ADMIN_PASSWORD,
  });
  if (!connectionString || process.env.NODE_ENV === "test" || !input.success) {
    throw new Error("Invalid provisioning configuration");
  }
  const db = new PrismaClient({ adapter: new PrismaPg({ connectionString }) });
  try {
    await createAccount(db, { ...input.data, role: "ADMIN" });
    console.log("Administrator created.");
  } finally {
    await db.$disconnect();
  }
}

main().catch(() => {
  console.error("Cannot create administrator. Check configuration and use an unused email.");
  process.exitCode = 1;
});
