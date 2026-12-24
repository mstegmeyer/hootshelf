import { toIsoDate } from "@hootshelf/core";
import type { Clock } from "../../clock.ts";

/**
 * The server's own date as `YYYY-MM-DD`, in its `TZ`: the day the demo resets
 * to, and the day of what KOReader sends without one. Everything else a person
 * records comes with their own day.
 */
export function serverToday(clock: Clock): string {
  return toIsoDate(new Date(clock.now()));
}

const dayMs = 24 * 60 * 60 * 1000;

const utc = (date: string) => Date.parse(`${date}T00:00:00Z`);

export function daysBetween(from: string, to: string): number {
  return Math.round((utc(to) - utc(from)) / dayMs);
}

export function shiftDate(date: string, days: number): string {
  return new Date(utc(date) + days * dayMs).toISOString().slice(0, 10);
}
