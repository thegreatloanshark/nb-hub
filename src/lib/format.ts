import { ConvexError } from "convex/values";

/** A readable message from a Convex or network error. */
export function errorMessage(err: unknown): string {
  if (err instanceof ConvexError) return typeof err.data === "string" ? err.data : "Something went wrong.";
  if (err instanceof Error) {
    const m = /ConvexError: ([^\n]+)/.exec(err.message) ?? /Uncaught Error: ([^\n]+)/.exec(err.message);
    return m ? m[1] : "Something went wrong. Please try again.";
  }
  return "Something went wrong.";
}

const IST = "Asia/Kolkata";

export function fmtDate(ms: number): string {
  return new Date(ms).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: IST });
}

export function fmtDateTime(ms: number): string {
  return new Date(ms).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit", timeZone: IST });
}

export function timeAgo(ms: number, now = Date.now()): string {
  const s = Math.max(0, Math.round((now - ms) / 1000));
  if (s < 60) return "just now";
  const m = Math.round(s / 60);
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} h ago`;
  const d = Math.round(h / 24);
  if (d < 7) return `${d} d ago`;
  return fmtDate(ms);
}

/** "2026-12-31" (a date input) to the end of that day in India, as ms. */
export function endOfDayIST(date: string): number | undefined {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return undefined;
  return Date.parse(`${date}T23:59:59+05:30`);
}

/** "2026-12-31" to the start of that day in India, as ms. */
export function startOfDayIST(date: string): number | undefined {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return undefined;
  return Date.parse(`${date}T00:00:00+05:30`);
}

/** ms to "2026-12-31" in India, for a date input. */
export function toDateInput(ms?: number): string {
  if (ms === undefined) return "";
  return new Date(ms + 5.5 * 3600_000).toISOString().slice(0, 10);
}
