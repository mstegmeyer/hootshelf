import { chapterAt, clock, opensAt, type Timeline } from "@hootshelf/core";
import { and, asc, eq, ne } from "drizzle-orm";
import { getAudiobook } from "./audiobooks.ts";
import { coverUrls } from "./library.ts";
import { storedOpenPlayer } from "./open-player.ts";
import { timeOfPlace } from "./player-rules.ts";
import { positionToOpen } from "./positions.ts";
import { getMyReading, listCurrent } from "./reading.ts";
import { book, bookFile, download, type LocalDb } from "./schema.ts";

export type CarChapter = {
  index: number;
  title: string;
  startMs: number;
  durationMs: number;
  startLabel: string;
};

export type CarBook = {
  bookId: string;
  fileId: string;
  title: string;
  authors: string;
  subtitle: string;
  coverPath: string | null;
  durationMs: number;
  positionMs: number;
  progress: number;
  chapters: CarChapter[];
};

export type CarLibraryStrings = {
  appName: string;
  continueSection: string;
  listeningSection: string;
  downloadedSection: string;
  chapters: string;
  chapterFallback: string;
  nowPlaying: string;
  emptySignedOut: string;
  emptyNoDownloads: string;
  speed: string;
  skipBack: string;
  skipForward: string;
  previousChapter: string;
  nextChapter: string;
};

export type CarLibrarySnapshot = {
  signedIn: boolean;
  strings: CarLibraryStrings;
  continueItem: CarBook | null;
  listening: CarBook[];
  downloaded: CarBook[];
};

export type CarPlaybackState = {
  bookId: string;
  fileId: string;
  bookTitle: string;
  chapterTitle: string;
  chapterIndex: number;
  chapterCount: number;
  authors: string;
  coverPath: string | null;
  playing: boolean;
  rate: number;
  positionMs: number;
  durationMs: number;
  chapterStartMs: number;
  chapterDurationMs: number;
  chapterElapsedMs: number;
  canPreviousChapter: boolean;
  canNextChapter: boolean;
  chapters: CarChapter[];
};

export const CHAPTER_RESTART_THRESHOLD_MS = 3000;
/** The car's speed cycle: every speed the phone offers, lowest first. */
export const CAR_SPEED_STEPS = [0.5, 0.75, 1, 1.25, 1.5, 1.75, 2] as const;

export function nextPlaybackRate(current: number): number {
  for (const step of CAR_SPEED_STEPS) {
    if (step > current) return step;
  }
  return CAR_SPEED_STEPS[0];
}

export function previousChapterStart(
  line: Timeline,
  time: number,
): number | null {
  if (line.chapters.length === 0) return null;
  const chapter = chapterAt(line, time);
  if (time - chapter.start > CHAPTER_RESTART_THRESHOLD_MS) {
    return chapter.start;
  }
  const previous =
    chapter.index > 0 ? line.chapters[chapter.index - 1] : undefined;
  return previous ? previous.start : 0;
}

export function nextChapterStart(line: Timeline, time: number): number | null {
  if (line.chapters.length === 0) return null;
  const chapter = chapterAt(line, time);
  const next = line.chapters[chapter.index + 1];
  return next ? next.start : null;
}

export function buildCarChapters(
  line: Timeline,
  chapterLabel: (number: number) => string,
): CarChapter[] {
  return line.chapters.map((ch, index) => ({
    index,
    title: ch.title.trim() || chapterLabel(index + 1),
    startMs: ch.start,
    durationMs: Math.max(
      0,
      (line.chapters[index + 1]?.start ?? line.duration) - ch.start,
    ),
    startLabel: clock(ch.start),
  }));
}

export function buildCarPlaybackState(input: {
  bookId: string;
  fileId: string;
  bookTitle: string;
  authors: string[];
  coverPath: string | null;
  line: Timeline;
  time: number;
  playing: boolean;
  rate: number;
  chapterLabel: (number: number) => string;
}): CarPlaybackState {
  const { line, time, chapterLabel } = input;
  const chapters = buildCarChapters(line, chapterLabel);
  const positionMs = Math.max(0, Math.min(line.duration, time));
  const authors = input.authors.join(", ");

  if (line.chapters.length > 0) {
    const ch = chapterAt(line, time);
    const chapterTitle =
      chapters[ch.index]?.title ?? chapterLabel(ch.index + 1);
    const chapterStartMs = ch.start;
    const chapterDurationMs = Math.max(0, ch.end - ch.start);
    const chapterElapsedMs = Math.max(
      0,
      Math.min(chapterDurationMs, time - ch.start),
    );
    return {
      bookId: input.bookId,
      fileId: input.fileId,
      bookTitle: input.bookTitle,
      chapterTitle,
      chapterIndex: ch.index,
      chapterCount: line.chapters.length,
      authors,
      coverPath: input.coverPath,
      playing: input.playing,
      rate: input.rate,
      positionMs,
      durationMs: line.duration,
      chapterStartMs,
      chapterDurationMs,
      chapterElapsedMs,
      canPreviousChapter:
        ch.index > 0 || chapterElapsedMs > CHAPTER_RESTART_THRESHOLD_MS,
      canNextChapter: ch.index + 1 < line.chapters.length,
      chapters,
    };
  }

  return {
    bookId: input.bookId,
    fileId: input.fileId,
    bookTitle: input.bookTitle,
    chapterTitle: input.bookTitle,
    chapterIndex: 0,
    chapterCount: 0,
    authors,
    coverPath: input.coverPath,
    playing: input.playing,
    rate: input.rate,
    positionMs,
    durationMs: line.duration,
    chapterStartMs: 0,
    chapterDurationMs: line.duration,
    chapterElapsedMs: Math.max(0, Math.min(line.duration, time)),
    canPreviousChapter: false,
    canNextChapter: false,
    chapters,
  };
}

export type PushedCarPlayback = { state: CarPlaybackState; pushedAt: number };

/**
 * Whether the car's display needs the new state. It counts on by itself while
 * playing, so the time alone is sent only when it is 1.5 s or more off, such
 * as after a seek.
 */
export function needsPlaybackPush(
  last: PushedCarPlayback | null,
  next: CarPlaybackState,
  now: number,
): boolean {
  if (!last) return true;
  const prev = last.state;
  if (
    prev.bookId !== next.bookId ||
    prev.fileId !== next.fileId ||
    prev.chapterIndex !== next.chapterIndex ||
    prev.chapterCount !== next.chapterCount ||
    prev.chapterTitle !== next.chapterTitle ||
    prev.playing !== next.playing ||
    prev.rate !== next.rate ||
    prev.coverPath !== next.coverPath ||
    prev.canPreviousChapter !== next.canPreviousChapter ||
    prev.canNextChapter !== next.canNextChapter
  ) {
    return true;
  }
  const dt = Math.max(0, now - last.pushedAt);
  const expected = prev.playing
    ? prev.chapterElapsedMs + dt * prev.rate
    : prev.chapterElapsedMs;
  return Math.abs(expected - next.chapterElapsedMs) >= 1500;
}

/**
 * The book's time for a place on the car's progress bar, which shows the
 * chapter playing, or the whole book when it has no chapters.
 */
export function carSeekTarget(
  line: Timeline,
  time: number,
  positionMs: number,
): number {
  const base = line.chapters.length > 0 ? chapterAt(line, time).start : 0;
  return base + Math.max(0, positionMs);
}

export function queryCarLibrary(
  db: LocalDb,
  options: {
    userId: string | null;
    activeFileId?: string | null;
    activeTime?: number | null;
    resolveCover: (thumbnailUrl: string | null) => string | null;
    chapterLabel: (number: number) => string;
    strings: CarLibraryStrings;
  },
): CarLibrarySnapshot {
  if (!options.userId) {
    return {
      signedIn: false,
      strings: options.strings,
      continueItem: null,
      listening: [],
      downloaded: [],
    };
  }

  const rows = db
    .select({
      fileId: download.fileId,
      bookId: book.id,
      title: book.title,
      authors: book.authors,
      coverPath: book.coverPath,
    })
    .from(download)
    .innerJoin(bookFile, eq(bookFile.id, download.fileId))
    .innerJoin(book, eq(book.id, bookFile.bookId))
    .where(
      and(
        eq(download.format, "audio"),
        eq(bookFile.format, "audio"),
        ne(download.how, "declined"),
      ),
    )
    .orderBy(asc(book.foldedTitle))
    .all();

  const downloaded: CarBook[] = [];
  const byFileId = new Map<string, CarBook>();
  const byBookId = new Map<string, CarBook>();
  let mostRecent: { book: CarBook; reachedAt: number } | null = null;

  for (const row of rows) {
    const audiobook = getAudiobook(db, row.fileId);
    if (!audiobook) continue;
    const line: Timeline = {
      duration: audiobook.duration,
      tracks: audiobook.tracks,
      chapters: audiobook.chapters,
    };
    const position = positionToOpen(db, row.fileId);
    const stored = timeOfPlace(position);
    const latestTime =
      getMyReading(db, options.userId, row.bookId)?.current?.time ?? null;
    const positionMs =
      row.fileId === options.activeFileId && options.activeTime != null
        ? Math.max(0, Math.min(line.duration, options.activeTime))
        : opensAt(line, stored, latestTime);
    const durationMs = line.duration;
    const progress =
      durationMs > 0 ? Math.min(1, Math.max(0, positionMs / durationMs)) : 0;
    const authors = row.authors.join(", ");
    const pct = Math.round(progress * 100);
    const subtitle =
      progress > 0 && progress < 1
        ? authors
          ? `${authors} · ${pct}%`
          : `${pct}%`
        : authors;
    const { thumbnailUrl } = coverUrls(row.bookId, row.coverPath);
    const item: CarBook = {
      bookId: row.bookId,
      fileId: row.fileId,
      title: row.title,
      authors,
      subtitle,
      coverPath: options.resolveCover(thumbnailUrl),
      durationMs,
      positionMs,
      progress,
      chapters: buildCarChapters(line, options.chapterLabel),
    };
    downloaded.push(item);
    byFileId.set(item.fileId, item);
    byBookId.set(item.bookId, item);
    if (
      position !== null &&
      (mostRecent === null || position.reachedAt > mostRecent.reachedAt)
    ) {
      mostRecent = { book: item, reachedAt: position.reachedAt };
    }
  }

  const listening: CarBook[] = [];
  const seenBooks = new Set<string>();
  for (const current of listCurrent(db, options.userId).items) {
    const item = byBookId.get(current.book.id);
    if (item && !seenBooks.has(item.bookId)) {
      seenBooks.add(item.bookId);
      listening.push(item);
    }
  }

  const activeItem = options.activeFileId
    ? (byFileId.get(options.activeFileId) ?? null)
    : null;
  const open = activeItem ? null : storedOpenPlayer(db);
  const openItem = open ? (byFileId.get(open.fileId) ?? null) : null;
  const continueItem =
    activeItem ?? openItem ?? mostRecent?.book ?? listening[0] ?? null;

  return {
    signedIn: true,
    strings: options.strings,
    continueItem,
    listening,
    downloaded,
  };
}
