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
