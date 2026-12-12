import { test, expect, type Page } from "@playwright/test";
import { fork } from "node:child_process";
import { once } from "node:events";

test("manage, discover, reserve and release inventory across roles", async ({
  page,
  browser,
}, info) => {
  const server = fork("dist/browser/tests/browser.js", [], {
    cwd: "../backend",
    env: { ...process.env, NODE_ENV: "test" },
  });
  const exit = once(server, "exit");
  const admin = await browser.newPage();
  const button = (p: Page, name: string) =>
    p.getByRole("button", { name, exact: true });
  const fill = (p: Page, label: string, value: string) =>
    p.getByLabel(label, { exact: true }).fill(value);
  const nav = (p: Page, name: string) =>
    p.getByRole("link", { name, exact: true }).click();
  async function capture(p: Page, name: string) {
    await p.evaluate(() => document.fonts.ready);
    expect(
      await p.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    await p.screenshot({
      path: info.outputPath(info.project.name + "-" + name + ".png"),
      animations: "disabled",
    });
  }
  try {
    const [{ port, email, admin: manager, password, code }] =
      await Promise.race([
        once(server, "message"),
        exit.then(() => {
          throw Error("Isolated server exited");
        }),
      ]);
    const origin = "http://127.0.0.1:" + port;
    async function login(p: Page, account: string) {
      await fill(p, "Email", account);
      await fill(p, "Password", password);
      await button(p, "Log in").click();
      await expect(p.getByText("Clay & Coffee")).toBeVisible();
    }
    await admin.goto(origin + "/login");
    await capture(admin, "login");
    await login(admin, manager);
    await nav(admin, "Manage events");
    await button(admin, "Create event").click();
    await capture(admin, "create");
    const name = "Midnight Frequencies";
    const date = new Date(Date.now() + 4 * 86400000).toISOString().slice(0, 10);
    for (const [key, value] of Object.entries({
      "Event code": code,
      "Event name": name,
      Venue: "The Loft, Bengaluru",
      Category: "Music",
      "Starts (IST)": date + "T20:00",
      "Price ₹": "899.25",
      "Available seats": "5",
    }))
      await fill(admin, key, value);
    await button(admin, "Save event").click();
    const row = (p: Page) => p.getByRole("article").filter({ hasText: name });
    await expect(row(admin)).toContainText(/8:00 pm IST/i);
    await capture(admin, "admin");
    await page.goto(origin + "/bookings");
    await nav(page, "Create account");
    await capture(page, "register");
    await page.keyboard.press("Tab");
    await expect(page.getByLabel("Email")).toBeFocused();
    await fill(page, "Email", email);
    await fill(page, "Password", password);
    await button(page, "Create account").click();
    await expect(page.getByText(/Account created/)).toBeVisible();
    await login(page, email);
    await page.goto(origin + "/admin");
    await expect(row(page)).toBeVisible();
    await expect(page.getByText("Manage events")).toHaveCount(0);
    expect(
      await page.evaluate(
        async () =>
          (
            await fetch("/api/events", {
              method: "POST",
              headers: {
                Authorization: "Bearer " + sessionStorage.getItem("eventline"),
              },
            })
          ).status,
      ),
    ).toBe(403);
    await capture(page, "discover");
    await button(page, "Filters").click();
    await fill(page, "Event name", "midnight");
    await fill(page, "Category", "music");
    await fill(page, "Minimum ₹", "899.25");
    await fill(page, "From (IST)", date);
    await fill(page, "To (IST)", date);
    await expect(page.getByRole("article")).toHaveCount(1);
    await capture(page, "search");
    const book = row(page).getByRole("button", { name: "Book" });
    await book.focus();
    await page.keyboard.press("Enter");
    await expect(page.getByRole("dialog")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect.soft(book).toBeFocused();
    await book.click();
    await fill(page, "Tickets", "2");
    await expect(page.getByLabel("Total")).toHaveText("₹1,798.50");
    await capture(page, "book");
    await button(page, "Confirm booking").click();
    await expect(page.getByText(/Booking confirmed/)).toBeVisible();
    await expect(row(page)).toContainText("3 seats left");
    await row(admin).getByText("Delete").click();
    await button(admin, "Confirm deletion").click();
    await expect(admin.getByRole("alert")).toContainText(
      "Confirmed bookings prevent deletion",
    );
    await admin.keyboard.press("Escape");
    await row(admin).getByText("Edit").click();
    await fill(admin, "Starts (IST)", date + "T21:00");
    await button(admin, "Save event").click();
    await expect(admin.getByRole("alert")).toContainText(
      "Confirmed bookings prevent rescheduling",
    );
    await fill(admin, "Starts (IST)", date + "T20:00");
    await fill(admin, "Price ₹", "999");
    await button(admin, "Save event").click();
    await expect(row(admin)).toContainText("₹999");
    await nav(page, "My bookings");
    await expect(row(page)).toContainText("₹1,798.50");
    await capture(page, "history");
    await button(page, "Cancel booking").click();
    await button(page, "Confirm cancellation").click();
    await expect(row(page)).toContainText("CANCELLED");
    await expect(row(page)).toContainText("₹1,798.50");
    await nav(page, "Discover");
    await expect(row(page)).toContainText("5 seats left");
    await row(admin).getByText("Add seats").click();
    await fill(admin, "Seats to add", "2");
    await button(admin, "Confirm addition").click();
    await expect(row(admin)).toContainText("7 available");
    await row(admin).getByText("Delete").click();
    await button(admin, "Confirm deletion").click();
    await expect(row(admin)).toHaveCount(0);
    await page.reload();
    await expect(page.getByText("Clay & Coffee")).toBeVisible();
    await expect(row(page)).toHaveCount(0);
    await button(page, "Log out").click();
    await expect(button(page, "Log in")).toBeVisible();
  } finally {
    if (server.connected) server.disconnect();
    await admin.close();
    expect((await exit)[0]).toBe(0);
  }
});
