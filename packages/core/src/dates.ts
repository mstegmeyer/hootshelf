const pad = (value: number) => String(value).padStart(2, "0");

/** A local date as `YYYY-MM-DD`. */
export function toIsoDate(date: Date): string {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** Today in the local calendar as `YYYY-MM-DD`. */
export function todayIso(now = new Date()): string {
  return toIsoDate(now);
}

/** A `YYYY-MM-DD` day as a local date. */
export function fromIsoDate(value: string): Date {
  const [year = 0, month = 1, day = 1] = value.split("-").map(Number);
  return new Date(year, month - 1, day);
}

/** Whole days from one `YYYY-MM-DD` date to another. */
export function daysBetween(from: string, to: string): number {
  return Math.round(
    (fromIsoDate(to).getTime() - fromIsoDate(from).getTime()) / 86_400_000,
  );
}

/**
 * Whether two `YYYY-MM-DD` dates are the same day. A loan that starts and
 * ends on one day is shown as a single date, not as a span of zero days.
 */
export function isSameDay(from: string, to: string): boolean {
  return from === to;
}

/**
 * The latest day a client may send as its today: the UTC date of `now` plus
 * one day, since the earliest time zone, UTC+14, is already in the next UTC day.
 */
export function latestDay(now: number): string {
  return new Date(now + 86_400_000).toISOString().slice(0, 10);
}
