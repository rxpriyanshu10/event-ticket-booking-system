import { test, expect, vi } from "vitest";
import { createApp } from "../src/app.js";
import { openTestDatabase } from "./database.js";

test.each([undefined, "short"])("rejects absent or weak JWT configuration (%s)", async (secret) => {
  const { db, cleanup } = await openTestDatabase();
  try {
    vi.stubEnv("JWT_SECRET", secret);
    expect(() => createApp(db)).toThrow(/JWT_SECRET/);
  } finally {
    vi.unstubAllEnvs();
    await cleanup();
  }
});
