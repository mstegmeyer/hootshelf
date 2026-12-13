import { chapterAt, type SleepTimer, type Timeline } from "./audio-timeline.ts";

export const skipBack = 15_000;
export const skipForward = 30_000;

export type SleepChoice = "off" | 15 | 30 | 60 | "chapter";

/** The timer a choice in the sleep menu starts. */
export function sleepFor(
  choice: SleepChoice,
  now: number,
  line: Timeline,
  time: number,
): SleepTimer {
  if (choice === "off") return null;
  if (choice === "chapter")
    return { kind: "chapter", end: chapterAt(line, time).end };
  return { kind: "time", until: now + choice * 60_000 };
}

/** A timer for the end of the chapter follows a jump into another chapter. */
export function sleepAfterMove(
  timer: SleepTimer,
  line: Timeline,
  time: number,
): SleepTimer {
  if (timer?.kind !== "chapter") return timer;
  return { kind: "chapter", end: chapterAt(line, time).end };
}

/** What `savePosition` stores for a time on the book's line. */
export function placeOf(time: number, duration: number) {
  const fraction = duration > 0 ? Math.min(Math.max(time / duration, 0), 1) : 0;
  return { locator: String(Math.max(0, Math.round(time))), fraction };
}

/** The time a stored place holds; an e-book's locator is not one. */
export function timeOfPlace(position: { locator: string } | null) {
  if (!position || !/^\d+$/.test(position.locator)) return null;
  return Number(position.locator);
}
