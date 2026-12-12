import { Admin } from "./Admin";
import { History } from "./History";
import { Discover } from "./Discover";
import { useState, useEffect } from "react";
import { Routes, Route, Navigate, NavLink } from "react-router-dom";
import {
  QueryClient,
  QueryClientProvider,
  useQuery,
} from "@tanstack/react-query";
import { LogOut, Ticket, Compass, LayoutDashboard } from "lucide-react";
import { api, type User } from "./api";
import { Auth } from "./Auth";

export function Brand() {
  return (
    <span className="brand">
      <span aria-hidden="true">
        <Ticket size={25} />
      </span>
      Eventline
    </span>
  );
}
export function App() {
  const [token, setToken] = useState(() => sessionStorage.getItem("eventline"));
  const [notice, setNotice] = useState("");
  function end(message = "") {
    sessionStorage.removeItem("eventline");
    setToken(null);
    setNotice(message);
  }
  useEffect(() => {
    const expire = () => end("Session expired. Log in again.");
    window.addEventListener("expired", expire);
    return () => window.removeEventListener("expired", expire);
  }, []);
  if (!token)
    return (
      <Routes>
        <Route path="/register" element={<Auth key="register" register />} />
        <Route
          path="/login"
          element={
            <Auth
              key="login"
              notice={notice}
              login={(value) => {
                sessionStorage.setItem("eventline", value);
                setToken(value);
                setNotice("");
              }}
            />
          }
        />
        <Route path="*" element={<Navigate to="/login" replace />} />
      </Routes>
    );
  return <Session logout={() => end()} />;
}

function Session({ logout }: { logout: () => void }) {
  const [client] = useState(
    () => new QueryClient({ defaultOptions: { queries: { retry: false } } }),
  );
  return (
    <QueryClientProvider client={client}>
      <Workspace logout={logout} />
    </QueryClientProvider>
  );
}

function Workspace({ logout }: { logout: () => void }) {
  const me = useQuery({
    queryKey: ["me"],
    queryFn: ({ signal }) => api<User>("/auth/me", "GET", undefined, signal),
  });
  if (me.isPending) return <main role="status">Checking session…</main>;
  if (me.isError)
    return (
      <main>
        <p role="alert">{me.error.message}</p>
        <button onClick={() => me.refetch()}>Retry</button>
        <button onClick={logout}>Log out</button>
      </main>
    );
  const admin = me.data.role === "ADMIN";
  return (
    <>
      <header>
        <div className="wrap flex items-center justify-between gap-4">
          <Brand />
          <nav aria-label="Main">
            <NavLink to="/">
              <Compass />
              Discover
            </NavLink>
            <NavLink to="/bookings">
              <Ticket />
              My bookings
            </NavLink>
            {admin && (
              <NavLink to="/admin">
                <LayoutDashboard />
                Manage events
              </NavLink>
            )}
          </nav>
          <div className="flex items-center gap-3">
            <span className="avatar" title={me.data.email}>
              {me.data.email[0].toUpperCase()}
            </span>
            <button
              aria-label="Log out"
              title="Log out"
              className="icon"
              onClick={logout}
            >
              <LogOut />
            </button>
          </div>
        </div>
      </header>
      <main className="wrap">
        <Routes>
          {admin && <Route path="/admin" element={<Admin />} />}
          <Route path="/bookings" element={<History />} />
          <Route path="/" element={<Discover />} />
          <Route path="*" element={<Navigate replace to="/" />} />
        </Routes>
      </main>
    </>
  );
}
