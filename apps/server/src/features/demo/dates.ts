import type { Clock } from "../../clock.ts";

const pad = (n: number) => String(n).padStart(2, "0");

/**
 * The server's own date as `YYYY-MM-DD`. Only the demo uses it, for the day
 * it resets to; everything a person records comes with their own day.
 */
export function serverToday(clock: Clock): string {
  const now = new Date(clock.now());
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

const dayMs = 24 * 60 * 60 * 1000;

const utc = (date: string) => Date.parse(`${date}T00:00:00Z`);

export function daysBetween(from: string, to: string): number {
  return Math.round((utc(to) - utc(from)) / dayMs);
}

export function shiftDate(date: string, days: number): string {
  return new Date(utc(date) + days * dayMs).toISOString().slice(0, 10);
}
