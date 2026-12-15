export type SleepChoice = "off" | 15 | 30 | 60 | "chapter";

export type SleepTimer =
  | { kind: "time"; until: number }
  | { kind: "chapter"; end: number }
  | null;

/** The part of a player's timeline the sleep timer needs. */
type Line = { duration: number; chapters: { start: number }[] };

/** The choices of the sleep menu, in the order they are shown. */
export const sleepChoices: SleepChoice[] = ["off", 15, 30, 60, "chapter"];

/** Where the chapter a time falls in ends; a book without chapters is one. */
function chapterEnd(line: Line, time: number) {
  let index = 0;
  for (const [i, chapter] of line.chapters.entries()) {
    if (chapter.start <= time) index = i;
  }
  return line.chapters[index + 1]?.start ?? line.duration;
}

/** The timer a choice in the sleep menu starts. */
export function sleepFor(
  choice: SleepChoice,
  now: number,
  line: Line,
  time: number,
): SleepTimer {
  if (choice === "off") return null;
  if (choice === "chapter")
    return { kind: "chapter", end: chapterEnd(line, time) };
  return { kind: "time", until: now + choice * 60_000 };
}

/** A timer for the end of the chapter follows a jump into another chapter. */
export function sleepAfterMove(
  timer: SleepTimer,
  line: Line,
  time: number,
): SleepTimer {
  if (timer?.kind !== "chapter") return timer;
  return { kind: "chapter", end: chapterEnd(line, time) };
}

/** Whether the sleep timer has run out: `now` is the clock, `time` the place on the book's line. */
export function sleepDue(timer: SleepTimer, now: number, time: number) {
  if (!timer) return false;
  return timer.kind === "time" ? now >= timer.until : time >= timer.end;
}
