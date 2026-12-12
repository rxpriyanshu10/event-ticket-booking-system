import { useState, useEffect } from "react";

export function inr(value: number | string | bigint) {
  const amount = BigInt(value);
  if (amount === 0n) return "Free";
  const whole = (amount / 100n).toLocaleString("en-IN");
  const fraction = amount % 100n;
  return (
    "₹" + whole + (fraction ? "." + String(fraction).padStart(2, "0") : "")
  );
}
export function india(iso: string, options: Intl.DateTimeFormatOptions) {
  return new Date(iso).toLocaleString("en-IN", {
    ...options,
    timeZone: "Asia/Kolkata",
  });
}
export function dateTime(iso: string) {
  return (
    india(iso, {
      day: "numeric",
      month: "short",
      year: "numeric",
      hour: "numeric",
      minute: "2-digit",
      hour12: true,
    }) + " IST"
  );
}
export function useStarted(iso: string) {
  const [started, setStarted] = useState(() => Date.parse(iso) <= Date.now());
  useEffect(() => {
    let timer: number;
    function check() {
      clearTimeout(timer);
      const remaining = Date.parse(iso) - Date.now();
      setStarted(remaining <= 0);
      if (remaining > 0)
        timer = window.setTimeout(check, Math.min(remaining, 2147483647));
    }
    check();
    document.addEventListener("visibilitychange", check);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", check);
    };
  }, [iso]);
  return started;
}
