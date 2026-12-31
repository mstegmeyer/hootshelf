import type { Timeline } from "@hootshelf/core";
import { describe, expect, test } from "vitest";
import {
  buildCarChapters,
  buildCarPlaybackState,
  CAR_SPEED_STEPS,
  type CarLibraryStrings,
  CHAPTER_RESTART_THRESHOLD_MS,
  carSeekTarget,
  needsPlaybackPush,
  nextChapterStart,
  nextPlaybackRate,
  previousChapterStart,
  queryCarLibrary,
} from "./car-library.ts";
import { declineDownload, recordDownload } from "./downloads.ts";
import { rememberOpenPlayer, storedOpenPlayer } from "./open-player.ts";
import { placeOf } from "./player-rules.ts";
import { savePosition } from "./positions.ts";
import {
  audioChapter,
  audioTrack,
  book,
  bookFile,
  type LocalDb,
  reading,
  readingProgress,
} from "./schema.ts";
import { foldedColumns, localCopy } from "./test/fixture.ts";

const USER_ID = "user-1";

const strings: CarLibraryStrings = {
  appName: "Hootshelf",
  continueSection: "Continue",
  listeningSection: "Listening",
  downloadedSection: "Downloaded",
  chapters: "Chapters",
  chapterFallback: "Chapter {{number}}",
  nowPlaying: "Now Playing",
  emptySignedOut: "Sign in to Hootshelf on your phone.",
  emptyNoDownloads:
    "Listen to a book in Hootshelf on your phone, and it shows up here.",
  needsConnection: "Needs a connection",
  speed: "Speed",
  skipBack: "Back 15 seconds",
  skipForward: "Forward 30 seconds",
  previousChapter: "Previous chapter",
  nextChapter: "Next chapter",
};

const chapterLabel = (number: number) => `Chapter ${number}`;

function seedBook(
  db: LocalDb,
  input: {
    id: string;
    title: string;
    authors?: string[];
    coverPath?: string | null;
    duration?: number;
  },
) {
  const authors = input.authors ?? ["Ada Author"];
  db.insert(book)
    .values({
      id: input.id,
      title: input.title,
      subtitle: null,
      authors,
      narrators: [],
      sortAs: input.title,
      ...foldedColumns(input.title, authors, input.title),
      description: null,
      pageCount: null,
      duration: input.duration ?? null,
      publishedYear: null,
      language: "en",
      coverPath: input.coverPath ?? null,
      coverTone: input.coverPath ? "#d4321f" : null,
      sources: [],
      genreId: null,
      seriesId: null,
      seriesPosition: null,
      createdAt: 1_700_000_000_000,
      createdBy: USER_ID,
    })
    .run();
}

function seedFile(
  db: LocalDb,
  input: {
    fileId: string;
    bookId: string;
    format: "audio" | "epub" | "pdf";
    size?: number;
    durationMs?: number;
    chapters?: { title: string; start: number }[];
  },
) {
  const size = input.size ?? 1000;
  db.insert(bookFile)
    .values({
      id: input.fileId,
      bookId: input.bookId,
      format: input.format,
      path: `books/${input.fileId}`,
      size,
      sha256: `sha-${input.fileId}`,
      isProtected: false,
      createdAt: 1_700_000_000_000,
      createdBy: USER_ID,
    })
    .run();

  if (input.format === "audio") {
    db.insert(audioTrack)
      .values({
        id: `track-${input.fileId}-0`,
        fileId: input.fileId,
        position: 0,
        path: "01.mp3",
        size,
        duration: input.durationMs ?? 120_000,
        sha256: `sha-track-${input.fileId}`,
        title: "Track 1",
      })
      .run();
    for (const [index, chapter] of (input.chapters ?? []).entries()) {
      db.insert(audioChapter)
        .values({
          id: `chapter-${input.fileId}-${index}`,
          fileId: input.fileId,
          position: index,
          title: chapter.title,
          start: chapter.start,
        })
        .run();
    }
  }
}

function seedReading(
  db: LocalDb,
  input: {
    id: string;
    bookId: string;
    createdAt: number;
    status?: "reading" | "want" | "read" | "abandoned";
    time?: number;
  },
) {
  db.insert(reading)
    .values({
      id: input.id,
      userId: USER_ID,
      bookId: input.bookId,
      status: input.status ?? "reading",
      startedOn: "2026-12-01",
      endedOn: null,
      rating: null,
      note: null,
      createdAt: input.createdAt,
    })
    .run();
  if (input.time !== undefined) {
    db.insert(readingProgress)
      .values({
        id: `progress-${input.id}`,
        readingId: input.id,
        date: "2026-12-02",
        page: null,
        time: input.time,
      })
      .run();
  }
}

const chapteredLine: Timeline = {
  duration: 180_000,
  tracks: [{ position: 0, duration: 180_000 }],
  chapters: [
    { title: "Opening", start: 0 },
    { title: "  ", start: 60_000 },
    { title: "Finale", start: 130_000 },
  ],
};

const plainLine: Timeline = {
  duration: 90_000,
  tracks: [{ position: 0, duration: 90_000 }],
  chapters: [],
};

describe("nextPlaybackRate", () => {
  test("steps through every phone speed and wraps to 0.5", () => {
    expect(CAR_SPEED_STEPS).toEqual([0.5, 0.75, 1, 1.25, 1.5, 1.75, 2]);
    expect(nextPlaybackRate(0.5)).toBe(0.75);
    expect(nextPlaybackRate(0.75)).toBe(1);
    expect(nextPlaybackRate(1)).toBe(1.25);
    expect(nextPlaybackRate(1.25)).toBe(1.5);
    expect(nextPlaybackRate(1.5)).toBe(1.75);
    expect(nextPlaybackRate(1.75)).toBe(2);
    expect(nextPlaybackRate(2)).toBe(0.5);
    expect(nextPlaybackRate(2.5)).toBe(0.5);
  });
});

describe("chapter navigation", () => {
  test("previousChapterStart restarts current chapter after threshold", () => {
    expect(
      previousChapterStart(
        chapteredLine,
        60_000 + CHAPTER_RESTART_THRESHOLD_MS + 1,
      ),
    ).toBe(60_000);
    expect(previousChapterStart(chapteredLine, 10_000)).toBe(0);
  });

  test("previousChapterStart moves to previous chapter at or below threshold", () => {
    expect(
      previousChapterStart(
        chapteredLine,
        60_000 + CHAPTER_RESTART_THRESHOLD_MS,
      ),
    ).toBe(0);
    expect(previousChapterStart(chapteredLine, 130_000)).toBe(60_000);
  });

  test("previousChapterStart returns 0 on first chapter within threshold and null without chapters", () => {
    expect(
      previousChapterStart(chapteredLine, CHAPTER_RESTART_THRESHOLD_MS),
    ).toBe(0);
    expect(previousChapterStart(plainLine, 15_000)).toBe(null);
  });

  test("nextChapterStart handles middle, last, and missing chapters", () => {
    expect(nextChapterStart(chapteredLine, 0)).toBe(60_000);
    expect(nextChapterStart(chapteredLine, 60_000)).toBe(130_000);
    expect(nextChapterStart(chapteredLine, 130_000)).toBe(null);
    expect(nextChapterStart(chapteredLine, 179_000)).toBe(null);
    expect(nextChapterStart(plainLine, 0)).toBe(null);
  });
});

const waitingLabel = "Waiting for a connection…";

describe("buildCarChapters and buildCarPlaybackState", () => {
  test("builds chapters with fallback labels, durations, and clock labels", () => {
    expect(buildCarChapters(chapteredLine, chapterLabel)).toEqual([
      {
        index: 0,
        title: "Opening",
        startMs: 0,
        durationMs: 60_000,
        startLabel: "0:00:00",
      },
      {
        index: 1,
        title: "Chapter 2",
        startMs: 60_000,
        durationMs: 70_000,
        startLabel: "0:01:00",
      },
      {
        index: 2,
        title: "Finale",
        startMs: 130_000,
        durationMs: 50_000,
        startLabel: "0:02:10",
      },
    ]);
  });

  test("builds playback state for chaptered audiobook", () => {
    const firstNearStart = buildCarPlaybackState({
      bookId: "b1",
      fileId: "f1",
      bookTitle: "Momo",
      authors: ["Michael Ende", "Narrator"],
      coverPath: "/cover.jpg",
      line: chapteredLine,
      time: CHAPTER_RESTART_THRESHOLD_MS,
      playing: true,
      waiting: false,
      waitingLabel,
      rate: 1.25,
      skipBack: 10,
      skipForward: 60,
      chapterLabel,
    });
    expect(firstNearStart.chapterTitle).toBe("Opening");
    expect(firstNearStart.chapterIndex).toBe(0);
    expect(firstNearStart.chapterCount).toBe(3);
    expect(firstNearStart.authors).toBe("Michael Ende, Narrator");
    expect(firstNearStart.chapterStartMs).toBe(0);
    expect(firstNearStart.chapterDurationMs).toBe(60_000);
    expect(firstNearStart.chapterElapsedMs).toBe(CHAPTER_RESTART_THRESHOLD_MS);
    expect(firstNearStart.canPreviousChapter).toBe(false);
    expect(firstNearStart.canNextChapter).toBe(true);
    expect(firstNearStart.chapters).toHaveLength(3);

    const firstPastThreshold = buildCarPlaybackState({
      bookId: "b1",
      fileId: "f1",
      bookTitle: "Momo",
      authors: ["Michael Ende"],
      coverPath: null,
      line: chapteredLine,
      time: CHAPTER_RESTART_THRESHOLD_MS + 1,
      playing: true,
      waiting: false,
      waitingLabel,
      rate: 1,
      skipBack: 15,
      skipForward: 30,
      chapterLabel,
    });
    expect(firstPastThreshold.canPreviousChapter).toBe(true);

    const lastChapter = buildCarPlaybackState({
      bookId: "b1",
      fileId: "f1",
      bookTitle: "Momo",
      authors: ["Michael Ende"],
      coverPath: null,
      line: chapteredLine,
      time: 130_000,
      playing: false,
      waiting: false,
      waitingLabel,
      rate: 1.5,
      skipBack: 10,
      skipForward: 60,
      chapterLabel,
    });
    expect(lastChapter.chapterTitle).toBe("Finale");
    expect(lastChapter.chapterIndex).toBe(2);
    expect(lastChapter.chapterElapsedMs).toBe(0);
    expect(lastChapter.canPreviousChapter).toBe(true);
    expect(lastChapter.canNextChapter).toBe(false);
  });

  test("says in the title that it waits, and leaves the chapters as they are", () => {
    const stateOf = (line: Timeline, waiting: boolean) =>
      buildCarPlaybackState({
        bookId: "b1",
        fileId: "f1",
        bookTitle: "Momo",
        authors: ["Michael Ende"],
        coverPath: null,
        line,
        time: 70_000,
        playing: true,
        waiting,
        waitingLabel,
        rate: 1,
        skipBack: 15,
        skipForward: 30,
        chapterLabel,
      });
    expect(stateOf(chapteredLine, true)).toEqual({
      ...stateOf(chapteredLine, false),
      waiting: true,
      chapterTitle: "Waiting for a connection…",
    });
    expect(stateOf(plainLine, true)).toMatchObject({
      chapterTitle: "Waiting for a connection…",
      bookTitle: "Momo",
    });
  });

  test("builds playback state for audiobook without chapters", () => {
    const state = buildCarPlaybackState({
      bookId: "b1",
      fileId: "f1",
      bookTitle: "Short Story",
      authors: ["A. Writer"],
      coverPath: null,
      line: plainLine,
      time: 25_000,
      playing: true,
      waiting: false,
      waitingLabel,
      rate: 1,
      skipBack: 15,
      skipForward: 30,
      chapterLabel,
    });
    expect(state).toEqual({
      bookId: "b1",
      fileId: "f1",
      bookTitle: "Short Story",
      chapterTitle: "Short Story",
      chapterIndex: 0,
      chapterCount: 0,
      authors: "A. Writer",
      coverPath: null,
      playing: true,
      waiting: false,
      rate: 1,
      skipBack: 15,
      skipForward: 30,
      positionMs: 25_000,
      durationMs: 90_000,
      chapterStartMs: 0,
      chapterDurationMs: 90_000,
      chapterElapsedMs: 25_000,
      canPreviousChapter: false,
      canNextChapter: false,
      chapters: [],
    });
  });
});

describe("needsPlaybackPush", () => {
  const stateAt = (
    time: number,
    overrides: Partial<Parameters<typeof buildCarPlaybackState>[0]> = {},
  ) =>
    buildCarPlaybackState({
      bookId: "b1",
      fileId: "f1",
      bookTitle: "Momo",
      authors: ["Michael Ende"],
      coverPath: null,
      line: chapteredLine,
      time,
      playing: true,
      waiting: false,
      waitingLabel,
      rate: 1,
      skipBack: 15,
      skipForward: 30,
      chapterLabel,
      ...overrides,
    });

  test("sends that the waiting starts and that it ends", () => {
    const plays = stateAt(10_000);
    const waits = stateAt(10_000, { waiting: true });
    expect(
      needsPlaybackPush({ state: plays, pushedAt: 1000 }, waits, 1000),
    ).toBe(true);
    expect(
      needsPlaybackPush({ state: waits, pushedAt: 1000 }, plays, 1000),
    ).toBe(true);
  });

  test("sends the first state", () => {
    expect(needsPlaybackPush(null, stateAt(10_000), 0)).toBe(true);
  });

  test("does not send time that passed as the car counts it", () => {
    const last = { state: stateAt(10_000), pushedAt: 1000 };
    expect(needsPlaybackPush(last, stateAt(30_000), 21_000)).toBe(false);

    const faster = { state: stateAt(10_000, { rate: 2 }), pushedAt: 1000 };
    expect(
      needsPlaybackPush(faster, stateAt(50_000, { rate: 2 }), 21_000),
    ).toBe(false);
  });

  test("does not send a drift below 1.5 s", () => {
    const last = { state: stateAt(10_000), pushedAt: 1000 };
    expect(needsPlaybackPush(last, stateAt(21_499), 11_000)).toBe(false);
    expect(needsPlaybackPush(last, stateAt(18_501), 11_000)).toBe(false);
  });

  test("sends a jump in either direction within the chapter", () => {
    const last = { state: stateAt(10_000), pushedAt: 1000 };
    expect(needsPlaybackPush(last, stateAt(21_500), 11_000)).toBe(true);
    expect(needsPlaybackPush(last, stateAt(18_500), 11_000)).toBe(true);
    expect(needsPlaybackPush(last, stateAt(50_000), 11_000)).toBe(true);
  });

  test("counts no time while paused", () => {
    const paused = { playing: false };
    const last = { state: stateAt(10_000, paused), pushedAt: 1000 };
    expect(needsPlaybackPush(last, stateAt(10_000, paused), 600_000)).toBe(
      false,
    );
    expect(needsPlaybackPush(last, stateAt(25_000, paused), 1000)).toBe(true);
  });

  test("counts no time while it waits for the server", () => {
    const waits = { waiting: true };
    const last = { state: stateAt(10_000, waits), pushedAt: 1000 };
    expect(needsPlaybackPush(last, stateAt(10_000, waits), 600_000)).toBe(
      false,
    );
  });

  test("sends a change of what the display shows although the time fits", () => {
    const last = { state: stateAt(10_000), pushedAt: 1000 };
    for (const change of [
      { playing: false },
      { waiting: true },
      { rate: 1.25 },
      { skipBack: 10 },
      { skipForward: 60 },
      { coverPath: "/cover.jpg" },
      { fileId: "f2" },
      { bookId: "b2" },
    ]) {
      expect(needsPlaybackPush(last, stateAt(10_000, change), 1000)).toBe(true);
    }
    const chapterEnd = { state: stateAt(59_900), pushedAt: 1000 };
    expect(needsPlaybackPush(chapterEnd, stateAt(60_000), 1100)).toBe(true);
  });
});

describe("carSeekTarget", () => {
  test("counts from the start of the chapter playing", () => {
    expect(carSeekTarget(chapteredLine, 75_000, 20_000)).toBe(80_000);
    expect(carSeekTarget(chapteredLine, 75_000, 0)).toBe(60_000);
    expect(carSeekTarget(chapteredLine, 5000, 20_000)).toBe(20_000);
  });

  test("counts from the start of a book without chapters", () => {
    expect(carSeekTarget(plainLine, 75_000, 20_000)).toBe(20_000);
  });

  test("stops at the start for a place before it", () => {
    expect(carSeekTarget(chapteredLine, 75_000, -500)).toBe(60_000);
    expect(carSeekTarget(plainLine, 75_000, -500)).toBe(0);
  });
});

describe("queryCarLibrary", () => {
  const defaultQuery = (
    db: LocalDb,
    overrides: Partial<Parameters<typeof queryCarLibrary>[1]> = {},
  ) =>
    queryCarLibrary(db, {
      userId: USER_ID,
      resolveCover: (url) => (url ? `file://${url}` : null),
      chapterLabel,
      strings,
      connected: true,
      ...overrides,
    });

  test("returns empty snapshot when signed out", () => {
    const db = localCopy();
    seedBook(db, { id: "b1", title: "Momo" });
    seedFile(db, { fileId: "f1", bookId: "b1", format: "audio" });
    recordDownload(db, {
      fileId: "f1",
      bookId: "b1",
      format: "audio",
      size: 1000,
      how: "hand",
    });

    expect(defaultQuery(db, { userId: null })).toEqual({
      signedIn: false,
      strings,
      continueItem: null,
      listening: [],
      downloaded: [],
    });
  });

  test("lists the downloaded non-declined audiobooks sorted by foldedTitle", () => {
    const db = localCopy();
    seedBook(db, { id: "b-zeta", title: "Zeta", authors: ["Zoe"] });
    seedBook(db, {
      id: "b-apfel",
      title: "Äpfel",
      authors: [],
      coverPath: "apfel.jpg",
    });
    seedBook(db, { id: "b-mid", title: "Beta", authors: ["Bob"] });
    seedBook(db, { id: "b-remote", title: "Remote Only" });
    seedBook(db, { id: "b-declined", title: "Declined" });
    seedBook(db, { id: "b-epub", title: "Ebook" });
    seedBook(db, { id: "b-pdf", title: "Manual" });

    seedFile(db, {
      fileId: "f-zeta",
      bookId: "b-zeta",
      format: "audio",
      durationMs: 100_000,
    });
    seedFile(db, {
      fileId: "f-apfel",
      bookId: "b-apfel",
      format: "audio",
      durationMs: 100_000,
    });
    seedFile(db, {
      fileId: "f-mid",
      bookId: "b-mid",
      format: "audio",
      durationMs: 100_000,
    });
    seedFile(db, { fileId: "f-remote", bookId: "b-remote", format: "audio" });
    seedFile(db, {
      fileId: "f-declined",
      bookId: "b-declined",
      format: "audio",
    });
    seedFile(db, { fileId: "f-epub", bookId: "b-epub", format: "epub" });
    seedFile(db, { fileId: "f-pdf", bookId: "b-pdf", format: "pdf" });

    recordDownload(db, {
      fileId: "f-zeta",
      bookId: "b-zeta",
      format: "audio",
      size: 1000,
      how: "hand",
    });
    recordDownload(db, {
      fileId: "f-apfel",
      bookId: "b-apfel",
      format: "audio",
      size: 1000,
      how: "auto",
    });
    recordDownload(db, {
      fileId: "f-mid",
      bookId: "b-mid",
      format: "audio",
      size: 1000,
      how: "hand",
    });
    declineDownload(db, {
      fileId: "f-declined",
      bookId: "b-declined",
      format: "audio",
      size: 1000,
    });
    recordDownload(db, {
      fileId: "f-epub",
      bookId: "b-epub",
      format: "epub",
      size: 1000,
      how: "hand",
    });
    recordDownload(db, {
      fileId: "f-pdf",
      bookId: "b-pdf",
      format: "pdf",
      size: 1000,
      how: "hand",
    });

    // Save progress for Äpfel (no authors) and Beta (with author).
    savePosition(db, "f-apfel", placeOf(25_000, 100_000), 1000);
    seedReading(db, {
      id: "r-mid",
      bookId: "b-mid",
      createdAt: 2000,
      time: 50_000,
    });

    const snapshot = defaultQuery(db);
    expect(snapshot.signedIn).toBe(true);
    expect(snapshot.downloaded.map((b) => b.bookId)).toEqual([
      "b-apfel",
      "b-mid",
      "b-zeta",
    ]);
    expect(snapshot.downloaded[0]?.subtitle).toBe("25%");
    expect(snapshot.downloaded[0]?.coverPath).toBe(
      "file:///api/v1/books/b-apfel/cover?size=thumb&v=apfel.jpg&c=d4321f",
    );
    expect(snapshot.downloaded[1]?.subtitle).toBe("Bob · 50%");
    expect(snapshot.downloaded[1]?.positionMs).toBe(50_000);
    expect(snapshot.downloaded[1]?.progress).toBe(0.5);
    expect(snapshot.downloaded[2]?.subtitle).toBe("Zoe");
    expect(snapshot.downloaded[2]?.coverPath).toBe(null);
  });

  test("listening preserves listCurrent order and holds audiobooks that are not on the phone", () => {
    const db = localCopy();
    seedBook(db, { id: "b1", title: "Alpha" });
    seedBook(db, { id: "b2", title: "Beta" });
    seedBook(db, { id: "b3", title: "Gamma" });
    seedBook(db, { id: "b4", title: "Delta" });

    seedFile(db, { fileId: "f1", bookId: "b1", format: "audio" });
    seedFile(db, { fileId: "f2", bookId: "b2", format: "audio" });
    seedFile(db, { fileId: "f3", bookId: "b3", format: "audio" });
    seedFile(db, { fileId: "f4", bookId: "b4", format: "epub" });

    recordDownload(db, {
      fileId: "f1",
      bookId: "b1",
      format: "audio",
      size: 1000,
      how: "hand",
    });
    recordDownload(db, {
      fileId: "f3",
      bookId: "b3",
      format: "audio",
      size: 1000,
      how: "hand",
    });
    recordDownload(db, {
      fileId: "f4",
      bookId: "b4",
      format: "epub",
      size: 1000,
      how: "hand",
    });

    // listCurrent sorts newest createdAt first: b1 (400), b2 (300, streams), b4 (200, epub), b3 (100).
    seedReading(db, { id: "r3", bookId: "b3", createdAt: 100 });
    seedReading(db, { id: "r4", bookId: "b4", createdAt: 200 });
    seedReading(db, { id: "r2", bookId: "b2", createdAt: 300 });
    seedReading(db, { id: "r1", bookId: "b1", createdAt: 400 });

    const snapshot = defaultQuery(db);
    expect(snapshot.listening.map((b) => b.bookId)).toEqual(["b1", "b2", "b3"]);
    expect(snapshot.downloaded.map((b) => b.bookId)).toEqual(["b1", "b3"]);
  });

  test("continueItem follows priority: activeFileId > storedOpenPlayer > most recent reachedAt > first listening > null", () => {
    const db = localCopy();
    // Empty DB -> null.
    expect(defaultQuery(db).continueItem).toBe(null);

    seedBook(db, { id: "b1", title: "Alpha" });
    seedBook(db, { id: "b2", title: "Beta" });
    seedBook(db, { id: "b3", title: "Gamma" });
    seedBook(db, { id: "b4", title: "Delta" });
    seedFile(db, {
      fileId: "f1",
      bookId: "b1",
      format: "audio",
      durationMs: 100_000,
    });
    seedFile(db, {
      fileId: "f2",
      bookId: "b2",
      format: "audio",
      durationMs: 100_000,
    });
    seedFile(db, {
      fileId: "f3",
      bookId: "b3",
      format: "audio",
      durationMs: 100_000,
    });
    seedFile(db, {
      fileId: "f4",
      bookId: "b4",
      format: "audio",
      durationMs: 100_000,
    });

    for (const n of [1, 2, 3, 4]) {
      recordDownload(db, {
        fileId: `f${n}`,
        bookId: `b${n}`,
        format: "audio",
        size: 1000,
        how: "hand",
      });
    }

    // 4. First listening item when there are no positions, open player, or activeFileId.
    seedReading(db, { id: "r1", bookId: "b1", createdAt: 100 });
    seedReading(db, { id: "r2", bookId: "b2", createdAt: 200 });
    expect(defaultQuery(db).continueItem?.bookId).toBe("b2");

    // 3. Most recent readingPosition.reachedAt overrides listening order.
    savePosition(db, "f1", placeOf(10_000, 100_000), 1000);
    savePosition(db, "f3", placeOf(20_000, 100_000), 5000);
    expect(defaultQuery(db).continueItem?.bookId).toBe("b3");

    // 2. storedOpenPlayer overrides most recent readingPosition.
    rememberOpenPlayer(db, {
      fileId: "f2",
      book: { id: "b2", title: "Beta", authors: [], thumbnailUrl: null },
    });
    expect(defaultQuery(db).continueItem?.bookId).toBe("b2");

    // A storedOpenPlayer that left the library is ignored without mutating DB.
    const unplayable = {
      fileId: "f-missing",
      book: {
        id: "b-missing",
        title: "Missing",
        authors: [],
        thumbnailUrl: null,
      },
    };
    rememberOpenPlayer(db, unplayable);
    expect(defaultQuery(db).continueItem?.bookId).toBe("b3");
    expect(storedOpenPlayer(db)).toEqual(unplayable);

    // 1. activeFileId overrides storedOpenPlayer and uses activeTime.
    rememberOpenPlayer(db, {
      fileId: "f2",
      book: { id: "b2", title: "Beta", authors: [], thumbnailUrl: null },
    });
    const withActive = defaultQuery(db, {
      activeFileId: "f4",
      activeTime: 40_000,
    });
    expect(withActive.continueItem?.bookId).toBe("b4");
    expect(withActive.continueItem?.positionMs).toBe(40_000);
    expect(withActive.continueItem?.progress).toBe(0.4);
  });

  test("a book that is not on the phone needs a connection only while there is none", () => {
    const db = localCopy();
    for (const id of ["1", "2"]) {
      seedBook(db, { id: `b${id}`, title: `Book ${id}`, coverPath: "c.jpg" });
      seedFile(db, {
        fileId: `f${id}`,
        bookId: `b${id}`,
        format: "audio",
        durationMs: 100_000,
      });
      seedReading(db, {
        id: `r${id}`,
        bookId: `b${id}`,
        createdAt: Number(id),
        time: 50_000,
      });
    }
    recordDownload(db, {
      fileId: "f1",
      bookId: "b1",
      format: "audio",
      size: 1000,
      how: "auto",
    });

    const secondLines = (connected: boolean) =>
      defaultQuery(db, { connected }).listening.map((b) => b.subtitle);
    expect(secondLines(true)).toEqual(["Ada Author · 50%", "Ada Author · 50%"]);
    expect(secondLines(false)).toEqual([
      "Needs a connection",
      "Ada Author · 50%",
    ]);
    expect(defaultQuery(db).listening[0]?.coverPath).toContain("c.jpg");
  });

  test("continues the open audiobook, on the phone or not", () => {
    const db = localCopy();
    seedBook(db, { id: "b1", title: "Alpha" });
    seedFile(db, { fileId: "f1", bookId: "b1", format: "audio" });
    expect(defaultQuery(db).continueItem).toBe(null);

    rememberOpenPlayer(db, {
      fileId: "f1",
      book: { id: "b1", title: "Alpha", authors: [], thumbnailUrl: null },
    });
    const snapshot = defaultQuery(db);
    expect(snapshot.continueItem?.bookId).toBe("b1");
    expect(snapshot.downloaded).toEqual([]);
  });
});
