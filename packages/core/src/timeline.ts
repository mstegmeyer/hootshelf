export type Track = { position: number; duration: number };

/** An audiobook's line of time; the track type may carry more (a url). */
export type Timeline<T extends Track = Track> = {
  duration: number;
  tracks: T[];
  chapters: { title: string; start: number }[];
};

const nearEnd = 3000;

/** How long Play waits to hear whether another device has a newer place. */
export const newerPlaceWaitMs = 1000;

/** The track a time on the book's line falls in, and the offset inside it. */
export function trackAt(line: Timeline<Track>, time: number) {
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
export function timeOf(line: Timeline<Track>, index: number, offset: number) {
  const before = line.tracks
    .slice(0, index)
    .reduce((sum, track) => sum + track.duration, 0);
  return before + offset;
}

/** The chapter a time falls in; a book without chapters is one. */
export function chapterAt(
  line: { duration: number; chapters: { title?: string; start: number }[] },
  time: number,
) {
  const { chapters } = line;
  let index = 0;
  for (const [i, chapter] of chapters.entries()) {
    if (chapter.start <= time) index = i;
  }
  const { title = "", start = 0 } = chapters[index] ?? {};
  return {
    index,
    title,
    start,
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
