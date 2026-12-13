export type Timeline = {
  duration: number;
  tracks: { position: number; duration: number }[];
  chapters: { title: string; start: number }[];
};

const nearEnd = 3000;

/** The track a time on the book's line falls in, and the offset inside it. */
export function trackAt(line: Timeline, time: number) {
  const clamped = Math.min(Math.max(time, 0), line.duration);
  let start = 0;
  for (const [index, track] of line.tracks.entries()) {
    const isLast = index === line.tracks.length - 1;
    if (clamped < start + track.duration || isLast) {
      return { index, offset: clamped - start };
    }
    start += track.duration;
  }
  return { index: 0, offset: 0 };
}

/** The time on the book's line of an offset into a track. */
export function timeOf(line: Timeline, index: number, offset: number) {
  const before = line.tracks
    .slice(0, index)
    .reduce((sum, track) => sum + track.duration, 0);
  return before + offset;
}

/** The chapter a time falls in; a book without chapters is one. */
export function chapterAt(line: Timeline, time: number) {
  const { chapters } = line;
  let index = 0;
  for (const [i, chapter] of chapters.entries()) {
    if (chapter.start <= time) index = i;
  }
  const chapter = chapters[index] ?? { title: "", start: 0 };
  return {
    index,
    title: chapter.title,
    start: chapter.start,
    end: chapters[index + 1]?.start ?? line.duration,
  };
}

/** Where the player opens: the stored place, else the latest entry's, else 0. */
export function opensAt(
  line: Timeline,
  stored: number | null,
  latestTime: number | null,
) {
  const place = stored ?? latestTime ?? 0;
  return place > line.duration - nearEnd ? 0 : place;
}

export type SleepTimer =
  | { kind: "time"; until: number }
  | { kind: "chapter"; end: number }
  | null;

/** Whether the sleep timer has run out: `now` is the clock, `time` the place on the book's line. */
export function sleepDue(timer: SleepTimer, now: number, time: number) {
  if (!timer) return false;
  return timer.kind === "time" ? now >= timer.until : time >= timer.end;
}
