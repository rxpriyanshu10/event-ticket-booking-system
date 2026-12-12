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
