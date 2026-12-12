import { useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { ArrowRight, Star, Music2, Ticket } from "lucide-react";
import { api } from "./api";
import { Brand } from "./App";

export function Auth({
  register = false,
  notice,
  login,
}: {
  register?: boolean;
  notice?: string;
  login?: (token: string) => void;
}) {
  const navigate = useNavigate();
  const location = useLocation();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <main className="auth">
      <aside>
        <Brand />
        <h1>
          Discover.
          <br />
          Book.
          <br />
          Experience.
        </h1>
        <div aria-hidden="true" className="stubs">
          <div>
            <Music2 />
          </div>
          <div>
            <Ticket />
          </div>
          <Star />
        </div>
      </aside>
      <form
        noValidate
        onSubmit={async (e) => {
          e.preventDefault();
          if (busy) return;
          const fields = new FormData(e.currentTarget);
          const email = String(fields.get("email")).trim();
          const password = String(fields.get("password"));
          if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
            return setError("Enter a valid email address.");
          if (password.length < 8)
            return setError("Use at least 8 characters.");
          setBusy(true);
          setError("");
          try {
            if (register) {
              await api("/auth/register", "POST", { email, password });
              navigate("/login", { replace: true, state: { created: true } });
            } else {
              const result = await api<{ token: string }>(
                "/auth/login",
                "POST",
                { email, password },
              );
              login?.(result.token);
              navigate("/", { replace: true });
            }
          } catch (err) {
            setError((err as Error).message);
          } finally {
            setBusy(false);
          }
        }}
      >
        <h2>{register ? "Create account" : "Welcome back"}</h2>
        <p>
          {register
            ? "Join Eventline to book your next event."
            : "Log in to discover events and manage tickets."}
        </p>
        {location.state?.created ? (
          <p role="status">Account created. Log in to continue.</p>
        ) : (
          notice && <p role="status">{notice}</p>
        )}
        <label>
          Email
          <input
            type="email"
            autoComplete="email"
            name="email"
            required
            placeholder="you@example.com"
          />
        </label>
        <label>
          Password
          <input
            name="password"
            autoComplete={register ? "new-password" : "current-password"}
            type="password"
            required
            placeholder="At least 8 characters"
          />
        </label>
        {error && <p role="alert">{error}</p>}
        <button className="primary" disabled={busy}>
          {busy ? "Please wait…" : register ? "Create account" : "Log in"}
          <ArrowRight />
        </button>
        <p>
          {register ? "Already a member? " : "New to Eventline? "}
          <Link to={register ? "/login" : "/register"}>
            {register ? "Log in" : "Create account"}
          </Link>
        </p>
      </form>
    </main>
  );
}
