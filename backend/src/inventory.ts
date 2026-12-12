import type { Event, Prisma } from "./generated/prisma/client.js";

// Lock the event first for every operation that depends on inventory or history.
// Read the clock only after PostgreSQL has granted this lock.
export async function lockEvent(tx: Prisma.TransactionClient, id: number) {
  const [event] = await tx.$queryRaw<Event[]>`
    SELECT * FROM "Event" WHERE id = ${id} AND "deletedAt" IS NULL FOR UPDATE
  `;
  return event;
}
