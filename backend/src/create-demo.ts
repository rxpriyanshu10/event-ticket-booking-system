import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "./generated/prisma/client.js";
import { seedDemo } from "./demo.js";

const url = new URL(process.env.DATABASE_URL ?? "about:blank");
if (process.env.NODE_ENV === "production" || process.env.NODE_ENV === "test" ||
    url.protocol !== "postgresql:" || url.host !== "127.0.0.1:5432" ||
    url.username !== "event_booking_dev_user" || url.pathname !== "/event_booking_dev" ||
    url.search || url.hash) throw new Error("Local development only");

const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: url.href }) });
try {
  const [row] = await db.$queryRaw<{ local: boolean }[]>`
    SELECT current_database() = 'event_booking_dev' AND current_user = 'event_booking_dev_user'
      AND inet_server_addr() = '127.0.0.1'::inet AND inet_server_port() = 5432 AS local`;
  if (!row?.local) throw new Error("Wrong database");
  const week = Math.floor(Date.now() / (7 * 86400000));
  await seedDemo(db, `DEMO-${week}-`);
  console.log("Demo lineup ready. Existing event codes skipped.");
} finally {
  await db.$disconnect();
}
