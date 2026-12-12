import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Dialog } from "./Dialog";
import { api } from "./api";
import type { Show } from "./Discover";
import { dateTime, inr, useStarted } from "./format";

export type Booking = {
  id: number;
  userId: number;
  eventId: number;
  tickets: number;
  unitPricePaise: number;
  totalPaise: string;
  bookedAt: string;
  status: "CONFIRMED" | "CANCELLED";
};

export function Book({
  event,
  finish,
}: {
  event: Show;
  finish: (message?: string, error?: boolean) => void;
}) {
  const [value, setValue] = useState("1");
  const started = useStarted(event.startsAt);
  const tickets = Number(value);
  const valid =
    Number.isInteger(tickets) &&
    tickets > 0 &&
    tickets <= event.availableSeats &&
    !started;
  const client = useQueryClient();
  const [busy, setBusy] = useState(false);
  async function reserve() {
    if (!valid || busy) return;
    setBusy(true);
    try {
      const result = await api<Booking>(
        "/events/" + event.id + "/book",
        "POST",
        { tickets },
      );
      finish(
        "Booking confirmed · #" + result.id + " · " + inr(result.totalPaise),
      );
    } catch (error) {
      finish((error as Error).message, true);
    } finally {
      void client.invalidateQueries({
        predicate: (q) =>
          ["events", "bookings"].includes(String(q.queryKey[0])),
      });
    }
  }
  return (
    <Dialog title="Book tickets" busy={busy} close={() => finish()}>
      <h3>{event.name}</h3>
      <p>
        {dateTime(event.startsAt)} · {event.venue}
      </p>
      <p>
        {inr(event.ticketPricePaise)} per ticket · {event.availableSeats}{" "}
        available
      </p>
      <label>
        Tickets
        <input
          type="number"
          disabled={busy}
          min="1"
          step="1"
          max={event.availableSeats}
          value={value}
          onChange={(e) => setValue(e.target.value)}
        />
      </label>
      {!valid && (
        <p role="alert">
          {started
            ? "Event has started"
            : "Choose a whole number within available seats."}
        </p>
      )}
      <div className="flex justify-between items-center">
        Total{" "}
        <strong aria-label="Total">
          {valid ? inr(BigInt(tickets) * BigInt(event.ticketPricePaise)) : "—"}
        </strong>
      </div>
      <button className="primary" disabled={!valid || busy} onClick={reserve}>
        {busy ? "Booking…" : "Confirm booking"}
      </button>
    </Dialog>
  );
}
