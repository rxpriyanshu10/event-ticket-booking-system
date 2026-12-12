import { useState } from "react";
import { Search } from "./Search";
import { useQuery } from "@tanstack/react-query";
import { CalendarDays, MapPin } from "lucide-react";
import { api } from "./api";
import { dateTime, inr, useStarted } from "./format";

export type Show = {
  id: number;
  code: string;
  name: string;
  category: string;
  venue: string;
  startsAt: string;
  availableSeats: number;
  ticketPricePaise: number;
};
export function useEvents(path = "/events") {
  return useQuery({
    queryKey: ["events", path],
    queryFn: ({ signal }) => api<Show[]>(path, "GET", undefined, signal),
  });
}
export function Discover() {
  const [path, change] = useState("/events");
  const events = useEvents(path);
  return (
    <>
      <h1>Upcoming events</h1>
      <Search change={change} />
      {events.isPending ? (
        <p role="status">Loading events…</p>
      ) : events.isError ? (
        <div role="alert">
          {events.error.message}
          <button onClick={() => events.refetch()}>Retry</button>
        </div>
      ) : events.data.length === 0 ? (
        <p className="empty">
          {path === "/events" ? "No upcoming events" : "No matching events"}
        </p>
      ) : (
        <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {events.data.map((event) => (
            <Card key={event.id} event={event} />
          ))}
        </div>
      )}
    </>
  );
}
function Card({ event }: { event: Show }) {
  const started = useStarted(event.startsAt);
  const seats = event.availableSeats;
  return (
    <article className="card">
      <div className="poster">
        <span>{event.category}</span>
      </div>
      <div className="p-5">
        <h2>{event.name}</h2>
        <p className="detail">
          <CalendarDays />
          {dateTime(event.startsAt)}
        </p>
        <p className="detail">
          <MapPin />
          {event.venue}
        </p>
        <footer className="flex items-center justify-between">
          <div>
            <strong>{inr(event.ticketPricePaise)}</strong>
            {started ? (
              <p>Booking closed</p>
            ) : (
              <p className="availability">
                {seats} {seats === 1 ? "seat" : "seats"} left
              </p>
            )}
          </div>
          <button className="primary" disabled={started || !seats}>
            {started ? "Started" : !seats ? "Sold out" : "Book"}
          </button>
        </footer>
      </div>
    </article>
  );
}
