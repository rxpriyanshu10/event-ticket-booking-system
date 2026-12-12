import { useState, useEffect } from "react";
import { Search as Lens, SlidersHorizontal } from "lucide-react";
import { paise } from "./format";

const filters = [
  ["venue", "Venue", "search"],
  ["category", "Category", "search"],
  ["minPricePaise", "Minimum ₹", "text"],
  ["maxPricePaise", "Maximum ₹", "text"],
  ["startDate", "From (IST)", "date"],
  ["endDate", "To (IST)", "date"],
];
export function Search({ change }: { change: (path: string) => void }) {
  const [values, setValues] = useState<Record<string, string>>({});
  const [expanded, toggle] = useState(false);
  const [error, setError] = useState("");
  const field = (key: string) => ({
    value: values[key] || "",
    onChange: (e: React.ChangeEvent<HTMLInputElement>) =>
      setValues({ ...values, [key]: e.target.value }),
  });
  useEffect(() => {
    const timer = setTimeout(() => {
      const params = new URLSearchParams();
      try {
        for (const [key, value] of Object.entries(values)) {
          if (value.trim())
            params.set(
              key,
              key.endsWith("Paise")
                ? String(paise(value.trim()))
                : value.trim(),
            );
        }
        setError("");
        change(params.size ? "/events/search?" + params : "/events");
      } catch (err) {
        setError((err as Error).message);
      }
    }, 250);
    return () => clearTimeout(timer);
  }, [values, change]);
  return (
    <section className="search" aria-label="Search events">
      <div className="flex items-center gap-3 flex-wrap">
        <label className="lens">
          <Lens />
          <input
            type="search"
            aria-label="Event name"
            placeholder="Search events by name"
            {...field("name")}
          />
        </label>
        <button aria-expanded={expanded} onClick={() => toggle(!expanded)}>
          <SlidersHorizontal />
          Filters
        </button>
        {Object.values(values).some(Boolean) && (
          <button className="plain" onClick={() => setValues({})}>
            Reset all
          </button>
        )}
      </div>
      {expanded && (
        <div className="grid gap-3 mt-4 sm:grid-cols-2 lg:grid-cols-6">
          {filters.map(([key, label, type]) => (
            <label key={key}>
              {label}
              <input
                type={type}
                inputMode={type === "text" ? "decimal" : undefined}
                {...field(key)}
              />
            </label>
          ))}
        </div>
      )}
      {error && <p role="alert">{error}</p>}
    </section>
  );
}
