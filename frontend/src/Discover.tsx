import { Poster } from "./Poster";
import { Book } from "./Book";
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
  const [selected, select] = useState<number>();
  const [notice, setNotice] = useState({ text: "", error: false });
  const active = events.data?.find((item) => item.id === selected);
  return (
    <>
      <div className="intro">
        <small>Discover</small>
        <h1>Upcoming events</h1>
      </div>
      <Search change={change} />
      {notice.text && (
        <p role={notice.error ? "alert" : "status"}>{notice.text}</p>
      )}
      {active && (
        <Book
          event={active}
          finish={(text = "", error = false) => {
            select(undefined);
            setNotice({ text, error });
          }}
        />
      )}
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
            <Card
              book={() => {
                setNotice({ text: "", error: false });
                select(event.id);
              }}
              key={event.id}
              event={event}
            />
          ))}
        </div>
      )}
    </>
  );
}
function Card({ event, book }: { event: Show; book: () => void }) {
  const started = useStarted(event.startsAt);
  const seats = event.availableSeats;
  return (
    <article className="card">
      <div className="poster">
        <Poster category={event.category} seed={event.name} />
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
              <p
                className={
                  "availability " + (!seats ? "none" : seats <= 10 ? "low" : "")
                }
              >
                {seats} {seats === 1 ? "seat" : "seats"} left
              </p>
            )}
          </div>
          <button
            onClick={book}
            className="primary"
            disabled={started || !seats}
          >
            {started ? "Started" : !seats ? "Sold out" : "Book"}
          </button>
        </footer>
      </div>
    </article>
  );
}
