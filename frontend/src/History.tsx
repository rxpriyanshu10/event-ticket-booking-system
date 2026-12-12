import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { api } from "./api";
import type { Booking } from "./Book";
import type { Show } from "./Discover";
import { Dialog } from "./Dialog";
import { inr, dateTime, useStarted } from "./format";

type Entry = Booking & {
  event: Omit<Show, "id" | "availableSeats" | "ticketPricePaise">;
};
export function History() {
  const rows = useQuery({
    queryKey: ["bookings"],
    queryFn: ({ signal }) =>
      api<Entry[]>("/bookings/me", "GET", undefined, signal),
  });
  return (
    <>
      <h1>My bookings</h1>
      {rows.isPending ? (
        <p role="status">Loading bookings…</p>
      ) : rows.isError ? (
        <div role="alert">
          {rows.error.message}
          <button onClick={() => rows.refetch()}>Retry</button>
        </div>
      ) : !rows.data.length ? (
        <div className="empty">
          <h2>No bookings yet</h2>
          <Link to="/">Discover events</Link>
        </div>
      ) : (
        <div className="grid gap-5">
          {rows.data.map((row) => (
            <Order key={row.id} row={row} />
          ))}
        </div>
      )}
    </>
  );
}
function Order({ row }: { row: Entry }) {
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const client = useQueryClient();
  const started = useStarted(row.event.startsAt);
  const eligible = !started && row.status === "CONFIRMED";
  async function cancel() {
    if (!eligible || busy) return;
    setBusy(true);
    setError("");
    try {
      const updated = await api<Booking>(
        "/bookings/" + row.id + "/cancel",
        "POST",
      );
      client.setQueryData<Entry[]>(["bookings"], (items) =>
        items?.map((item) =>
          item.id === row.id ? { ...item, ...updated } : item,
        ),
      );
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setConfirm(false);
      await client.invalidateQueries({
        predicate: (q) =>
          ["events", "bookings"].includes(String(q.queryKey[0])),
      });
      setBusy(false);
    }
  }
  return (
    <article className="order">
      <section>
        <span className={"tag " + row.status}>{row.status}</span>
        <h2>{row.event.name}</h2>
        <p>
          {dateTime(row.event.startsAt)} · {row.event.venue}
        </p>
        <p>
          #{row.id} · Booked {dateTime(row.bookedAt)}
        </p>
      </section>
      <section>
        <p>
          {row.tickets} × {inr(row.unitPricePaise)}
        </p>
        <strong>{inr(row.totalPaise)}</strong>
        {eligible && (
          <button disabled={busy} onClick={() => setConfirm(true)}>
            Cancel booking
          </button>
        )}
        {error && <p role="alert">{error}</p>}
      </section>
      {confirm && eligible && (
        <Dialog
          title="Cancel booking?"
          close={() => setConfirm(false)}
          busy={busy}
        >
          <p>
            Release {row.tickets} ticket(s) for {row.event.name}? This cannot be
            undone.
          </p>
          <button className="danger" disabled={busy} onClick={cancel}>
            Confirm cancellation
          </button>
        </Dialog>
      )}
    </article>
  );
}
