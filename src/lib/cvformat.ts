const IST = "Asia/Kolkata";

export function formatDate(ms: number | undefined): string {
  if (ms === undefined) return "—";
  return new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: IST }).format(ms);
}

export function formatDateTime(ms: number): string {
  return new Intl.DateTimeFormat("en-IN", {
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
    timeZone: IST,
  }).format(ms);
}

/** yyyy-mm-dd in IST, for <input type="date">. */
export function toDateInput(ms: number | undefined): string {
  if (ms === undefined) return "";
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: IST }).format(ms);
  return parts;
}

/** End of the chosen day in IST. */
export function fromDateInput(value: string): number {
  return new Date(`${value}T23:59:00+05:30`).getTime();
}

export function isOverdue(deadline: number | undefined, closed: boolean): boolean {
  return deadline !== undefined && !closed && deadline < Date.now();
}

export function errorMessage(e: unknown): string {
  if (e && typeof e === "object" && "data" in e && typeof (e as { data: unknown }).data === "string") {
    return (e as { data: string }).data;
  }
  return "Something went wrong. Please try again.";
}
