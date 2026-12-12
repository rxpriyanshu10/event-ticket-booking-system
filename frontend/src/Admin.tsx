import { useState, type FormEvent } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Plus, Pencil, Trash2 } from "lucide-react";
import { api, ApiError } from "./api";
import { Dialog } from "./Dialog";
import { useEvents, type Show } from "./Discover";
import { dateTime, inr, paise } from "./format";

type Action =
  | { title: "Create event"; event?: undefined }
  | { title: "Edit event" | "Add seats" | "Delete event"; event: Show };
export function Admin() {
  const events = useEvents();
  const [action, setAction] = useState<Action>();
  const [message, setMessage] = useState("");
  return (
    <>
      <div className="flex gap-4 items-center justify-between flex-wrap mb-6">
        <h1>Manage events</h1>
        <button
          className="primary"
          onClick={() => setAction({ title: "Create event" })}
        >
          <Plus />
          Create event
        </button>
      </div>
      {message && <p role="status">{message}</p>}
      {events.isPending ? (
        <p>Loading events…</p>
      ) : events.isError ? (
        <div role="alert">
          {events.error.message}
          <button onClick={() => events.refetch()}>Retry</button>
        </div>
      ) : events.data.length === 0 ? (
        <p className="empty">No upcoming events</p>
      ) : (
        <div className="management">
          {events.data.map((event) => (
            <article key={event.id}>
              <section>
                <small>
                  {event.code} · {event.category}
                </small>
                <h2>{event.name}</h2>
                <p>
                  {event.venue} · {dateTime(event.startsAt)}
                </p>
              </section>
              <div>
                <b>{inr(event.ticketPricePaise)}</b>
                <p>{event.availableSeats} available</p>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  onClick={() => setAction({ title: "Edit event", event })}
                >
                  <Pencil />
                  Edit
                </button>
                <button
                  onClick={() => setAction({ title: "Add seats", event })}
                >
                  <Plus />
                  Add seats
                </button>
                <button
                  className="remove"
                  onClick={() => setAction({ title: "Delete event", event })}
                >
                  <Trash2 />
                  Delete
                </button>
              </div>
            </article>
          ))}
        </div>
      )}
      {action && (
        <Editor
          action={action}
          finish={(notice = "") => {
            setAction(undefined);
            setMessage(notice);
          }}
        />
      )}
    </>
  );
}
function Editor({
  action,
  finish,
}: {
  action: Action;
  finish: (message?: string) => void;
}) {
  const { event, title } = action;
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const client = useQueryClient();
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    const fields = new FormData(e.currentTarget);
    const read = (key: string) => String(fields.get(key)).trim();
    const path = event ? "/events/" + event.id : "/events";
    setBusy(true);
    setError("");
    try {
      if (title === "Delete event") {
        await api(path, "DELETE");
        finish("Event deleted");
      } else if (title === "Add seats") {
        await api(path + "/add-seats", "POST", {
          seats: Number(read("seats")),
        });
        finish("Seats added");
      } else {
        const details = {
          code: read("code"),
          name: read("name"),
          category: read("category"),
          venue: read("venue"),
          startsAt: new Date(read("startsAt") + "+05:30").toISOString(),
          ticketPricePaise: paise(read("price")),
        };
        if (event) await api(path, "PUT", details);
        else
          await api(path, "POST", {
            ...details,
            availableSeats: Number(read("availableSeats")),
          });
        finish(event ? "Event updated" : "Event created");
      }
      void client.invalidateQueries();
    } catch (err) {
      setError((err as Error).message);
      if (err instanceof ApiError && [403, 404].includes(err.status))
        void client.invalidateQueries();
    } finally {
      setBusy(false);
    }
  }
  const start = event
    ? new Date(Date.parse(event.startsAt) + 330 * 60000)
        .toISOString()
        .slice(0, -1)
    : "";
  return (
    <Dialog title={title} close={() => finish()} busy={busy}>
      <form onSubmit={submit}>
        {title === "Delete event" ? (
          <p>Delete {event.name}? You cannot undo this action.</p>
        ) : title === "Add seats" ? (
          <>
            <p>
              {event.name} · {event.availableSeats} seats available
            </p>
            <label>
              Seats to add
              <input
                name="seats"
                type="number"
                min="1"
                max="2147483647"
                required
              />
            </label>
          </>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2">
            <label>
              Event code
              <input name="code" defaultValue={event?.code} required />
            </label>
            <label>
              Category
              <input name="category" defaultValue={event?.category} required />
            </label>
            <label className="sm:col-span-2">
              Event name
              <input name="name" defaultValue={event?.name} required />
            </label>
            <label className="sm:col-span-2">
              Venue
              <input name="venue" defaultValue={event?.venue} required />
            </label>
            <label className="sm:col-span-2">
              Starts (IST)
              <input
                name="startsAt"
                type="datetime-local"
                step="0.001"
                required
                defaultValue={start}
              />
            </label>
            <label>
              Price ₹
              <input
                name="price"
                inputMode="decimal"
                required
                defaultValue={
                  event
                    ? Math.floor(event.ticketPricePaise / 100) +
                      "." +
                      String(event.ticketPricePaise % 100).padStart(2, "0")
                    : ""
                }
              />
            </label>
            {!event && (
              <label>
                Available seats
                <input
                  name="availableSeats"
                  type="number"
                  min="0"
                  max="2147483647"
                  required
                />
              </label>
            )}
          </div>
        )}
        {error && <p role="alert">{error}</p>}
        <button
          disabled={busy}
          className={title === "Delete event" ? "danger" : "primary"}
        >
          {busy
            ? "Saving…"
            : title === "Delete event"
              ? "Confirm deletion"
              : title === "Add seats"
                ? "Confirm addition"
                : "Save event"}
        </button>
      </form>
    </Dialog>
  );
}
