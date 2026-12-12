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
