import { existsSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client.js";

export async function openTestDatabase() {
  if (existsSync(".env")) process.loadEnvFile();
  const connectionString = process.env.TEST_DATABASE_URL;
  if (process.env.NODE_ENV !== "test" || !connectionString) {
    throw new Error("Set NODE_ENV=test and TEST_DATABASE_URL for database tests");
  }

  if (!URL.canParse(connectionString)) throw new Error("Invalid test database URL");
  const url = new URL(connectionString);
  if (url.protocol !== "postgresql:" || url.host !== "127.0.0.1:5432" ||
      url.username !== "event_booking_test_user" || url.pathname !== "/event_booking_test" ||
      url.search || url.hash || !url.password) {
    throw new Error("Expected the isolated local test connection");
  }

  const db = new PrismaClient({ adapter: new PrismaPg({ connectionString }) });
  async function verify(tx: Pick<PrismaClient, "$queryRaw">) {
    const [row] = await tx.$queryRaw<{ safe: boolean }[]>`
      SELECT current_database() = 'event_booking_test'
        AND current_user = 'event_booking_test_user'
        AND session_user = current_user
        AND inet_server_addr() = '127.0.0.1'::inet
        AND inet_server_port() = 5432
        AND NOT has_database_privilege('event_booking_dev', 'CONNECT') AS safe
    `;
    if (!row?.safe) throw new Error("Test database isolation check failed");
  }

  try {
    await verify(db);
  } catch (error) {
    await db.$disconnect();
    throw error;
  }

  const email = `registration-${randomUUID()}@example.test`;
  const otherEmail = `other-${email}`;
  const eventPrefix = randomUUID().toUpperCase() + "-";
  return {
    db,
    email,
    otherEmail,
    eventPrefix,
    async cleanup() {
      try {
        await db.$transaction(async (tx) => {
          await verify(tx);
          const events = { code: { startsWith: eventPrefix } };
          await tx.booking.deleteMany({ where: { event: events } });
          await tx.event.deleteMany({ where: events });
          await tx.user.deleteMany({ where: { email: { in: [email, otherEmail] } } });
        });
      } finally {
        await db.$disconnect();
      }
    },
  };
}
