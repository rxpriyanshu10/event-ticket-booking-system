import { once } from "node:events";
import { randomBytes, randomUUID } from "node:crypto";
import { resolve } from "node:path";
import express from "express";
import { Client } from "pg";
import { createApp } from "../src/app.js";
import { createAccount } from "../src/accounts.js";
import { openTestDatabase } from "./database.js";

if (!process.send) throw new Error("Launch via Playwright");
const fixture = await openTestDatabase();
const { db, email, otherEmail, eventPrefix } = fixture;
const lock = new Client({ connectionString: process.env.TEST_DATABASE_URL });
try {
  await lock.connect();
  await lock.query("SELECT pg_advisory_lock(418192)");
  process.env.JWT_SECRET = randomBytes(32).toString("hex");
  const password = randomUUID();
  await createAccount(db, { email: otherEmail, password, role: "ADMIN" });
  const shows: [string, string, string, number, number][] = [
    ["Clay & Coffee", "Studio Marigold, Mumbai", "Workshop", 125000, 6],
    ["Off Script", "The Corner Club, Delhi", "Comedy", 59900, 0],
    ["Forms in Motion", "Northlight Gallery, Delhi", "Art", 0, 120],
    ["Afterglow Sessions", "Courtyard 12, Pune", "Music", 74950, 27],
    ["The Sunday Table", "Cedar House, Mumbai", "Food", 155000, 8],
  ];
  await db.event.createMany({
    data: shows.map(([name, venue, category, ticketPricePaise, availableSeats], i) => {
      const startsAt = new Date(Date.now() + (8 + 2*i) * 86400000);
      startsAt.setUTCHours(13, 0, 0, 0);
      return { code: eventPrefix + i, name, venue, category, ticketPricePaise, availableSeats, startsAt };
    }),
  });

  const app = createApp(db);
  const root = resolve("../frontend/dist");
  app.use(express.static(root));
  app.get(["/login", "/register", "/admin", "/bookings"], (_req, res) => {
    res.sendFile(resolve(root, "index.html"));
  });
  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  try {
    const address = server.address();
    if (!address || typeof address === "string") throw new Error("No local port");
    const disconnected = once(process, "disconnect");
    process.send({ port: address.port, email, admin: otherEmail, password, code: eventPrefix + "LIVE" });
    await disconnected;
  } finally {
    server.close();
    server.closeAllConnections();
    await once(server, "close");
  }
} finally {
  try { await fixture.cleanup(); } finally { await lock.end(); }
}
