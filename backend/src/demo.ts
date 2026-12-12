import type { PrismaClient } from "./generated/prisma/client.js";

const lineup: [string, string, string, number, number][] = [
  ["Midnight Frequencies", "The Loft, Bengaluru", "Music", 89900, 42],
  ["Clay & Coffee", "Studio Marigold, Mumbai", "Workshop", 125000, 6],
  ["Off Script", "The Corner Club, Delhi", "Comedy", 59900, 0],
  ["Afterglow Sessions", "Courtyard 12, Pune", "Music", 74950, 27],
  ["Forms in Motion", "Northlight Gallery, Delhi", "Art", 0, 120],
  ["The Sunday Table", "Cedar House, Mumbai", "Food", 155000, 8],
  ["Design Assembly", "The Foundry, Bengaluru", "Design", 210000, 51],
  ["City Lights Run", "River Park, Pune", "Sports", 35000, 36],
  ["Indie Film Night", "The Box, Mumbai", "Cinema", 45000, 14],
];

export async function seedDemo(db: PrismaClient, prefix: string) {
  const today = new Date(Date.now() + 330 * 60000);
  today.setUTCHours(0, 0, 0, 0);
  const data = lineup.map(([name, venue, category, ticketPricePaise, availableSeats], i) => {
    const startsAt = new Date(today);
    startsAt.setUTCDate(today.getUTCDate() + 3 + i * 2);
    startsAt.setUTCHours([14, 5, 13][i % 3], 30);
    return { code: prefix + (i + 1), name, venue, category, startsAt, ticketPricePaise, availableSeats };
  });
  await db.event.createMany({ data, skipDuplicates: true });
}
