import { chapterAt } from "./timeline.ts";

/** A number is minutes. */
export type SleepChoice = "off" | number | "chapter";

export type SleepTimer =
  { kind: "time"; until: number } | { kind: "chapter"; end: number } | null;

/** The part of a player's timeline the sleep timer needs. */
type Line = { duration: number; chapters: { start: number }[] };

/** The minutes that the sleep timer's card offers beside a person's own. */
export const sleepPresets = [15, 30, 45];

/** The minutes a person can set, and those the card shows before they did. */
export const sleepRange = { min: 1, max: 120, step: 5, first: 40 };

export const nearestSleepMinutes = (minutes: number) =>
  Math.min(sleepRange.max, Math.max(sleepRange.min, minutes));

/** The minutes in what a person typed, or null while there are none. */
export function typedSleepMinutes(text: string): number | null {
  const minutes = Number(text.replace(/\D/g, ""));
  return minutes === 0 ? null : nearestSleepMinutes(minutes);
}

/** The minutes until a timer stops the book, the last one counting as whole. */
export const sleepMinutesLeft = (until: number, now: number) =>
  Math.ceil(Math.max(0, until - now) / 60_000);

/** The timer a choice in the sleep timer's card starts. */
export function sleepFor(
  choice: SleepChoice,
  now: number,
  line: Line,
  time: number,
): SleepTimer {
  if (choice === "off") return null;
  if (choice === "chapter")
    return { kind: "chapter", end: chapterAt(line, time).end };
  return { kind: "time", until: now + choice * 60_000 };
}

/** More minutes for a timer that runs by the clock; one by the chapter has its end. */
export function addSleep(
  timer: SleepTimer,
  minutes: number,
  now: number,
): SleepTimer {
  if (timer?.kind !== "time") return timer;
  return { kind: "time", until: Math.max(timer.until, now) + minutes * 60_000 };
}

/** A timer for the end of the chapter follows a jump into another chapter. */
export function sleepAfterMove(
  timer: SleepTimer,
  line: Line,
  time: number,
): SleepTimer {
  if (timer?.kind !== "chapter") return timer;
  return { kind: "chapter", end: chapterAt(line, time).end };
}

/** Whether the sleep timer has run out: `now` is the clock, `time` the place on the book's line. */
export function sleepDue(timer: SleepTimer, now: number, time: number) {
  if (!timer) return false;
  return timer.kind === "time" ? now >= timer.until : time >= timer.end;
}
