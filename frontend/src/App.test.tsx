import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { expect, test, vi } from "vitest";
import { App } from "./App";

const user = { id: 8, email: "guest@example.test", role: "USER" };
const secret = "synthetic-example";
const json = (value: unknown, status = 200) => Response.json(value, { status });
const click = (name: string) =>
  fireEvent.click(screen.getByRole("button", { name }));
function fill(label: string, value: string) {
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
}
function open(
  path: string,
  handler: (path: string, init: RequestInit) => Response | Promise<Response>,
  role = "USER",
) {
  const http = vi.fn((url: string, init: RequestInit = {}) => {
    if (url === "/api/auth/me" && role)
      return Promise.resolve(json({ ...user, role }));
    return Promise.resolve(handler(url, init));
  });
  vi.stubGlobal("fetch", http);
  render(
    <MemoryRouter initialEntries={[path]}>
      <App />
    </MemoryRouter>,
  );
  return http;
}
function credentials() {
  fill("Email", user.email);
  fill("Password", secret);
}

test("protected routes require login, reject short passwords and show server errors", async () => {
  const http = open("/bookings", () =>
    json({ error: "Invalid email or password" }, 401),
  );
  await screen.findByRole("heading", { name: "Welcome back" });
  credentials();
  fill("Password", "short");
  click("Log in");
  expect(await screen.findByRole("alert")).toHaveTextContent(/8 characters/);
  expect(http).not.toHaveBeenCalled();
  fill("Password", secret);
  click("Log in");
  await screen.findByText("Invalid email or password");
});

test("register, log in with bearer identity and log out", async () => {
  const http = open("/register", (path) =>
    path.endsWith("/register")
      ? json(user, 201)
      : path.endsWith("/login")
        ? json({ token: "test-token" })
        : json([]),
  );
  credentials();
  click("Create account");
  await screen.findByText(/Account created/);
  credentials();
  click("Log in");
  await screen.findByRole("link", { name: "My bookings" });
  for (const path of ["/api/auth/register", "/api/auth/login"]) {
    const call = http.mock.calls.find(([url]) => url === path);
    expect(call?.[1]?.method).toBe("POST");
    expect(JSON.parse(String(call?.[1]?.body))).toEqual({
      email: user.email,
      password: secret,
    });
  }
  const me = http.mock.calls.find(([url]) => url === "/api/auth/me");
  expect(new Headers(me?.[1]?.headers).get("Authorization")).toBe(
    "Bearer test-token",
  );
  expect(sessionStorage.getItem("eventline")).toBe("test-token");
  expect(screen.queryByRole("link", { name: "Manage events" })).toBeNull();
  click("Log out");
  await screen.findByRole("heading", { name: "Welcome back" });
  expect(sessionStorage.getItem("eventline")).toBeNull();
});

test("refresh restores admin navigation from the current database identity", async () => {
  sessionStorage.setItem("eventline", "restored");
  open("/", () => json([]), "ADMIN");
  await screen.findByRole("link", { name: "Manage events" });
});

test("a rejected session returns to login and clears the token", async () => {
  sessionStorage.setItem("eventline", "expired");
  open("/", () => json({ error: "Unauthorized" }, 401), "");
  await screen.findByText(/Session expired/);
  expect(sessionStorage.getItem("eventline")).toBeNull();
});

const show = {
  id: 2,
  code: "SUN",
  name: "Sunset Sessions",
  category: "Music",
  venue: "The Courtyard",
  startsAt: "2099-02-05T14:00:00.000Z",
  ticketPricePaise: 19999,
  availableSeats: 8,
};
function visit(handler: Parameters<typeof open>[1], path = "/", role = "USER") {
  sessionStorage.setItem("eventline", "verified");
  return open(path, handler, role);
}
test("discover shows venue, India time, price, seats and disables unavailable events", async () => {
  visit(() =>
    json([
      show,
      { ...show, id: 3, name: "Full", availableSeats: 0, ticketPricePaise: 0 },
      { ...show, id: 4, name: "Past", startsAt: "2000-01-01T00:00:00Z" },
    ]),
  );
  await screen.findByText(show.name);
  expect(screen.getAllByText(show.category)).toHaveLength(3);
  expect(screen.getAllByText(show.venue)).toHaveLength(3);
  expect(screen.getAllByText(/7:30 pm IST/i).length).toBeGreaterThan(0);
  expect(screen.getByText("8 seats left")).toBeVisible();
  expect(screen.getAllByText("₹199.99").length).toBeGreaterThan(0);
  expect(screen.getByText("Free")).toBeVisible();
  expect(screen.getByRole("button", { name: "Book" })).toBeEnabled();
  for (const name of ["Sold out", "Started"])
    expect(screen.getByRole("button", { name })).toBeDisabled();
});
test("discover tracks a start boundary on an open page", async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(show.startsAt).getTime() - 500);
  visit(() => json([show]));
  await screen.findByRole("button", { name: "Book" });
  vi.setSystemTime(new Date(show.startsAt));
  expect(await screen.findByRole("button", { name: "Started" })).toBeDisabled();
});
test("discover loads, explains failure and can retry into an empty list", async () => {
  let release!: (r: Response) => void;
  let tries = 0;
  visit(() =>
    ++tries === 1
      ? new Promise<Response>((resolve) => (release = resolve))
      : json([]),
  );
  await screen.findByText("Loading events…");
  release(json({ error: "Events unavailable" }, 500));
  await screen.findByText("Events unavailable");
  click("Retry");
  await screen.findByText("No upcoming events");
});

test("search combines all filters in paise, clears one and resets", async () => {
  const http = visit((path) => json(path === "/api/events" ? [show] : []));
  await screen.findByText(show.name);
  click("Filters");
  fill("Event name", "Sun");
  fill("Venue", "Hall");
  fill("Category", "Music");
  fill("Minimum ₹", "0.29");
  fill("Maximum ₹", "299.5");
  fill("From (IST)", "2030-01-01");
  fill("To (IST)", "2030-01-31");
  await screen.findByText("No matching events");
  const latest = () =>
    Object.fromEntries(
      new URL(http.mock.calls.at(-1)![0], "http://localhost").searchParams,
    );
  expect(latest()).toEqual({
    name: "Sun",
    venue: "Hall",
    category: "Music",
    minPricePaise: "29",
    maxPricePaise: "29950",
    startDate: "2030-01-01",
    endDate: "2030-01-31",
  });
  fill("Venue", "");
  await waitFor(() => expect(latest()).not.toHaveProperty("venue"));
  expect(latest().name).toBe("Sun");
  click("Reset all");
  await screen.findByText(show.name);
});
test("search ignores slower results and rejects fractional paise", async () => {
  let finish!: (r: Response) => void;
  visit((path) =>
    path.endsWith("old")
      ? new Promise<Response>((r) => (finish = r))
      : json([
          { ...show, name: path.endsWith("new") ? "New show" : "Initial" },
        ]),
  );
  await screen.findByText("Initial");
  fill("Event name", "old");
  await waitFor(() => expect(finish).toBeDefined());
  fill("Event name", "new");
  await screen.findByText("New show");
  finish(json([show]));
  click("Filters");
  fill("Minimum ₹", "1.234");
  await screen.findByText(/two decimal places/);
  expect(screen.queryByText(show.name)).toBeNull();
});

test.each([
  [19999, 2, "₹399.98"],
  [0, 3, "Free"],
  [2147483647, 2147483647, "₹46,11,68,60,14,13,24,206.09"],
])(
  "reserve tickets with exact totals at %i paise",
  async (price, qty, total) => {
    const tickets = Number(qty);
    const event = { ...show, ticketPricePaise: price, availableSeats: tickets };
    let finish!: (r: Response) => void;
    const http = visit((path) =>
      path.endsWith("/book")
        ? new Promise<Response>((r) => (finish = r))
        : json([event]),
    );
    await screen.findByText(show.name);
    click("Book");
    const dialog = within(screen.getByRole("dialog"));
    expect(dialog.getByText(show.name)).toBeVisible();
    for (const n of [0, 1.5, tickets + 1]) {
      fill("Tickets", String(n));
      expect(
        dialog.getByRole("button", { name: "Confirm booking" }),
      ).toBeDisabled();
    }
    fill("Tickets", String(qty));
    expect(dialog.getByLabelText("Total")).toHaveTextContent(String(total));
    click("Confirm booking");
    expect(dialog.getByRole("button", { name: "Booking…" })).toBeDisabled();
    expect(screen.queryByText(/Booking confirmed/)).toBeNull();
    await waitFor(() => expect(finish).toBeDefined());
    const calls = http.mock.calls.filter(
      ([url]) => url === "/api/events/2/book",
    );
    expect(calls).toHaveLength(1);
    expect(calls[0][1]?.method).toBe("POST");
    expect(JSON.parse(String(calls[0][1]?.body))).toEqual({ tickets });
    finish(
      json(
        { id: 5, totalPaise: String(BigInt(tickets) * BigInt(Number(price))) },
        201,
      ),
    );
    await screen.findByText(/Booking confirmed/);
    await waitFor(() =>
      expect(
        http.mock.calls.filter(([url]) => url === "/api/events"),
      ).toHaveLength(2),
    );
  },
);
test("reserve conflict explains stale availability and reloads inventory", async () => {
  let count = 0;
  visit((path) =>
    path.endsWith("/book")
      ? json({ error: "Insufficient seats" }, 409)
      : json([{ ...show, availableSeats: count++ ? 0 : 2 }]),
  );
  await screen.findByText(show.name);
  click("Book");
  click("Confirm booking");
  await screen.findByText("Insufficient seats");
  await screen.findByRole("button", { name: "Sold out" });
  expect(screen.queryByText(/Booking confirmed/)).toBeNull();
});

const pastOrder = {
  id: 21,
  userId: 8,
  eventId: 2,
  event: show,
  status: "CONFIRMED",
  tickets: 2,
  unitPricePaise: 9550,
  totalPaise: "19100",
  bookedAt: "2026-01-01T12:00:00Z",
};
test("history preserves cancelled and past orders and confirms eligible cancellation once", async () => {
  let cancelled = false;
  const http = visit((path, init) => {
    if (path === "/api/bookings/21/cancel" && init.method === "POST") {
      cancelled = true;
      return json({ ...pastOrder, status: "CANCELLED" });
    }
    if (path !== "/api/bookings/me") return json([]);
    return json([
      { ...pastOrder, status: cancelled ? "CANCELLED" : "CONFIRMED" },
      { ...pastOrder, id: 22, status: "CANCELLED" },
      {
        ...pastOrder,
        id: 23,
        event: { ...show, startsAt: "2020-01-01T00:00:00Z" },
      },
    ]);
  }, "/bookings");
  await screen.findByText(/#21/);
  expect(screen.getAllByText(show.name)).toHaveLength(3);
  expect(screen.getAllByText(/₹95.50/)).toHaveLength(3);
  expect(screen.getAllByText("₹191")).toHaveLength(3);
  expect(screen.getAllByText(/5:30 pm IST/i)).toHaveLength(3);
  expect(screen.getAllByText("CONFIRMED")).toHaveLength(2);
  click("Cancel booking");
  expect(cancelled).toBe(false);
  click("Confirm cancellation");
  await waitFor(() => expect(screen.getAllByText("CANCELLED")).toHaveLength(2));
  expect(screen.queryByText("Cancel booking")).toBeNull();
  expect(screen.getAllByText("₹191")).toHaveLength(3);
  expect(
    http.mock.calls.filter(([url]) => url.endsWith("/cancel")),
  ).toHaveLength(1);
});
test("history retries errors and handles empty data", async () => {
  let release!: (r: Response) => void;
  let tries = 0;
  visit(
    () =>
      ++tries === 1 ? new Promise<Response>((r) => (release = r)) : json([]),
    "/bookings",
  );
  await screen.findByText("Loading bookings…");
  release(json({ error: "History unavailable" }, 500));
  await screen.findByText("History unavailable");
  click("Retry");
  await screen.findByText("No bookings yet");
});

test("management denies direct user navigation", async () => {
  visit(() => json([show]), "/admin");
  await screen.findByText(show.name);
  expect(screen.queryByText("Create event")).toBeNull();
  expect(screen.queryByText("Manage events")).toBeNull();
});
test("management creates and replaces metadata in IST without updating seats", async () => {
  const writes: unknown[] = [];
  visit(
    (path, init) => {
      if (init.body)
        writes.push([path, init.method, JSON.parse(String(init.body))]);
      return json(init.body ? show : [show]);
    },
    "/admin",
    "ADMIN",
  );
  await screen.findByText(show.name);
  click("Create event");
  fill("Event code", "SUN");
  fill("Event name", show.name);
  fill("Venue", show.venue);
  fill("Category", show.category);
  fill("Starts (IST)", "2099-02-05T19:30");
  fill("Price ₹", "199.99");
  fill("Available seats", "8");
  click("Save event");
  const { id, ...data } = show;
  await waitFor(() => expect(writes).toEqual([["/api/events", "POST", data]]));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  click("Edit");
  expect(screen.queryByLabelText("Available seats")).toBeNull();
  fill("Price ₹", "0");
  click("Save event");
  const { availableSeats, ...metadata } = data;
  await waitFor(() =>
    expect(writes[1]).toEqual([
      "/api/events/2",
      "PUT",
      { ...metadata, ticketPricePaise: 0 },
    ]),
  );
});
test("management adds seats separately and confirms deletion with conflicts and 204", async () => {
  let deletes = 0;
  const http = visit(
    (path, init) => {
      if (init.method === "DELETE")
        return ++deletes === 1
          ? json({ error: "Confirmed bookings prevent deletion" }, 409)
          : new Response(null, { status: 204 });
      return json(deletes === 2 ? [] : [show]);
    },
    "/admin",
    "ADMIN",
  );
  await screen.findByText(show.name);
  click("Add seats");
  fill("Seats to add", "3");
  click("Confirm addition");
  await waitFor(() =>
    expect(
      http.mock.calls.some(
        ([url, init]) =>
          url === "/api/events/2/add-seats" &&
          init?.method === "POST" &&
          init.body === '{"seats":3}',
      ),
    ).toBe(true),
  );
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  click("Delete");
  expect(deletes).toBe(0);
  click("Confirm deletion");
  await screen.findByText("Confirmed bookings prevent deletion");
  click("Confirm deletion");
  await screen.findByText("No upcoming events");
  expect(deletes).toBe(2);
});

test("QA: cancellation conflict reconciles status without losing a large original total", async () => {
  let cancelled = false;
  visit((path) => {
    if (path.endsWith("/cancel")) {
      cancelled = true;
      return json({ error: "Booking already cancelled" }, 409);
    }
    return json([
      {
        ...pastOrder,
        status: cancelled ? "CANCELLED" : "CONFIRMED",
        tickets: 2147483647,
        unitPricePaise: 2147483647,
        totalPaise: "4611686014132420609",
      },
    ]);
  }, "/bookings");
  await screen.findByText("CONFIRMED");
  click("Cancel booking");
  click("Confirm cancellation");
  await screen.findByText("Booking already cancelled");
  await screen.findByText("CANCELLED");
  expect(screen.queryByText("Cancel booking")).toBeNull();
  expect(screen.getByText("₹46,11,68,60,14,13,24,206.09")).toBeVisible();
});
test("QA: a lost reservation response never confirms or automatically retries the purchase", async () => {
  const http = visit((path) =>
    path.endsWith("/book")
      ? Promise.reject(new TypeError("offline"))
      : json([show]),
  );
  await screen.findByText(show.name);
  click("Book");
  click("Confirm booking");
  await screen.findByText(/Check the result before trying again/);
  expect(screen.queryByText(/Booking confirmed/)).toBeNull();
  await waitFor(() =>
    expect(
      http.mock.calls.filter(([path]) => path === "/api/events"),
    ).toHaveLength(2),
  );
  expect(
    http.mock.calls.filter(([path]) => path.endsWith("/book")),
  ).toHaveLength(1);
});
test("QA: logout discards private history even while another account is loading", async () => {
  let second = false;
  visit(
    (path) => {
      if (path.endsWith("/login")) {
        second = true;
        return json({ token: "second" });
      }
      if (path.endsWith("/auth/me"))
        return json(
          second ? { ...user, id: 9, email: "second@example.test" } : user,
        );
      if (path.endsWith("/bookings/me"))
        return second ? new Promise<Response>(() => {}) : json([pastOrder]);
      return json([]);
    },
    "/bookings",
    "",
  );
  await screen.findByText(/#21/);
  click("Log out");
  await screen.findByLabelText("Email");
  fill("Email", "second@example.test");
  fill("Password", secret);
  click("Log in");
  fireEvent.click(await screen.findByRole("link", { name: "My bookings" }));
  await screen.findByText("Loading bookings…");
  expect(screen.queryByText(/#21/)).toBeNull();
});
