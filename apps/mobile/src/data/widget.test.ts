import { coverColorIndex } from "@hootshelf/core";
import { describe, expect, test } from "vitest";
import { coverCloths } from "../theme.ts";
import { recordDownload } from "./downloads.ts";
import { savePosition } from "./positions.ts";
import { book, bookFile, reading, readingProgress } from "./schema.ts";
import { localCopy } from "./test/fixture.ts";
import {
  progressLine,
  type WidgetBook,
  type WidgetTexts,
  widgetBooks,
  widgetSnapshot,
} from "./widget.ts";

type Db = ReturnType<typeof localCopy>;

function addBook(
  db: Db,
  id: string,
  options: {
    pageCount?: number | null;
    duration?: number | null;
    coverPath?: string | null;
    files?: {
      id: string;
      format: "epub" | "pdf" | "audio";
      isProtected?: boolean;
    }[];
  } = {},
) {
  db.insert(book)
    .values({
      id,
      title: `Book ${id}`,
      subtitle: null,
      authors: ["Ada", "Ben"],
      narrators: [],
      sortAs: id,
      foldedTitle: id,
      foldedSortKey: id,
      foldedSearchText: id,
      description: null,
      pageCount: options.pageCount ?? null,
      duration: options.duration ?? null,
      publishedYear: null,
      language: "en",
      coverPath: options.coverPath ?? null,
      sources: [],
      genreId: null,
      seriesId: null,
      seriesPosition: null,
      createdAt: 1,
      createdBy: null,
    })
    .run();
  for (const file of options.files ?? []) {
    db.insert(bookFile)
      .values({
        id: file.id,
        bookId: id,
        format: file.format,
        path: `${file.id}.${file.format}`,
        size: 1000,
        sha256: "abc",
        isProtected: file.isProtected ?? false,
        createdAt: 1,
        createdBy: null,
      })
      .run();
  }
}

function startReading(
  db: Db,
  id: string,
  bookId: string,
  createdAt: number,
  {
    userId = "me",
    status = "reading",
  }: {
    userId?: string;
    status?: "want" | "reading" | "read" | "abandoned";
  } = {},
) {
  db.insert(reading)
    .values({
      id,
      userId,
      bookId,
      status,
      startedOn: null,
      endedOn: null,
      rating: null,
      note: null,
      createdAt,
    })
    .run();
}

function logProgress(
  db: Db,
  readingId: string,
  date: string,
  entry: { page?: number; time?: number },
) {
  db.insert(readingProgress)
    .values({
      id: `${readingId}-${date}`,
      readingId,
      date,
      page: entry.page ?? null,
      time: entry.time ?? null,
    })
    .run();
}

const texts: WidgetTexts = {
  pageOf: (page, total) => `Page ${page} of ${total}`,
  page: (page) => `Page ${page}`,
  left: (ms) => `${Math.round(ms / 60_000)} min left`,
  notStarted: "Not started yet",
  empty: "Nothing on the go",
};

const at = (day: string) => new Date(`${day}T00:00:00`).getTime();

describe("widgetBooks", () => {
  test("lists only my books being read, most recently active first, at most three", () => {
    const db = localCopy();
    for (const id of ["a", "b", "c", "d", "e", "f"]) addBook(db, id);
    addBook(db, "g", { files: [{ id: "g-epub", format: "epub" }] });
    // Started on the 1st, nothing since.
    startReading(db, "ra", "a", at("2026-12-01"));
    // Started earlier, progress logged on the 10th.
    startReading(db, "rb", "b", at("2026-11-01"));
    logProgress(db, "rb", "2026-12-10", { page: 10 });
    // Started earlier still, its file read at noon on the 10th.
    startReading(db, "rg", "g", at("2026-10-01"));
    savePosition(
      db,
      "g-epub",
      { locator: "x", fraction: 0.1 },
      at("2026-12-10") + 43_200_000,
    );
    startReading(db, "rc", "c", at("2026-11-15"));
    // Not mine, and not being read.
    startReading(db, "rd", "d", at("2026-12-20"), { userId: "other" });
    startReading(db, "re", "e", at("2026-12-20"), { status: "want" });
    startReading(db, "rf", "f", at("2026-12-20"), { status: "read" });

    expect(widgetBooks(db, "me").map((b) => b.bookId)).toEqual(["g", "b", "a"]);
  });

  test("opens the file read last when it is on the device, else the book's page", () => {
    const db = localCopy();
    addBook(db, "a", {
      files: [
        { id: "a-audio", format: "audio" },
        { id: "a-epub", format: "epub" },
      ],
    });
    addBook(db, "b", { files: [{ id: "b-epub", format: "epub" }] });
    addBook(db, "c", {
      files: [{ id: "c-epub", format: "epub", isProtected: true }],
    });
    startReading(db, "ra", "a", 1);
    startReading(db, "rb", "b", 2);
    startReading(db, "rc", "c", 3);
    recordDownload(db, {
      fileId: "a-audio",
      bookId: "a",
      format: "audio",
      size: 1,
      how: "hand",
    });
    recordDownload(db, {
      fileId: "a-epub",
      bookId: "a",
      format: "epub",
      size: 1,
      how: "hand",
    });
    recordDownload(db, {
      fileId: "c-epub",
      bookId: "c",
      format: "epub",
      size: 1,
      how: "hand",
    });
    savePosition(db, "a-epub", { locator: "x", fraction: 0.1 }, 10);
    savePosition(db, "a-audio", { locator: "1000", fraction: 0.1 }, 20);

    const open = Object.fromEntries(
      widgetBooks(db, "me").map((b) => [b.bookId, b.open]),
    );
    expect(open).toEqual({
      a: { route: "player", fileId: "a-audio" },
      // Not downloaded.
      b: null,
      // Copy-protected EPUBs do not open here.
      c: null,
    });
  });

  test("is empty when nothing is being read", () => {
    expect(widgetBooks(localCopy(), "me")).toEqual([]);
  });
});

const sample = (overrides: Partial<WidgetBook>): WidgetBook => ({
  bookId: "b1",
  title: "Momo",
  authors: ["Michael Ende"],
  page: null,
  time: null,
  pageCount: null,
  duration: null,
  thumbnailUrl: null,
  open: null,
  activeAt: 0,
  ...overrides,
});

describe("progressLine", () => {
  test("words pages, time left and no progress", () => {
    expect(progressLine(sample({ page: 40, pageCount: 200 }), texts)).toBe(
      "Page 40 of 200",
    );
    expect(progressLine(sample({ page: 40 }), texts)).toBe("Page 40");
    expect(
      progressLine(sample({ time: 600_000, duration: 3_600_000 }), texts),
    ).toBe("50 min left");
    expect(progressLine(sample({ time: 3_725_000 }), texts)).toBe("1:02:05");
    expect(progressLine(sample({}), texts)).toBe("Not started yet");
  });
});

describe("widgetSnapshot", () => {
  test("words each book and points it at its screen", () => {
    const snapshot = widgetSnapshot(
      [
        sample({ page: 50, pageCount: 200, thumbnailUrl: "/cover" }),
        sample({
          bookId: "b2",
          title: "Krabat",
          authors: ["Otfried Preußler", "Someone"],
          time: 900_000,
          duration: 3_600_000,
          open: { route: "player", fileId: "f2" },
        }),
        sample({ bookId: "b/3", open: { route: "read", fileId: "f3" } }),
      ],
      texts,
      (b) => (b.thumbnailUrl ? `${b.bookId}.jpg` : null),
    );
    expect(snapshot).toEqual({
      version: 1,
      empty: "Nothing on the go",
      books: [
        {
          id: "b1",
          title: "Momo",
          authors: "Michael Ende",
          progress: "Page 50 of 200",
          share: 0.25,
          cover: "b1.jpg",
          letter: "M",
          tile: coverCloths[coverColorIndex("b1", coverCloths.length)],
          url: "hootshelf://reading/books/b1",
        },
        {
          id: "b2",
          title: "Krabat",
          authors: "Otfried Preußler, Someone",
          progress: "45 min left",
          share: 0.25,
          cover: null,
          letter: "K",
          tile: coverCloths[coverColorIndex("b2", coverCloths.length)],
          url: "hootshelf://player?bookId=b2&fileId=f2",
        },
        {
          id: "b/3",
          title: "Momo",
          authors: "Michael Ende",
          progress: "Not started yet",
          share: null,
          cover: null,
          letter: "M",
          tile: coverCloths[coverColorIndex("b/3", coverCloths.length)],
          url: "hootshelf://read?bookId=b%2F3&fileId=f3",
        },
      ],
    });
  });

  test("gives a book without a cover the first letter of its title", () => {
    const letter = (title: string) =>
      widgetSnapshot([sample({ title })], texts, () => null).books[0]?.letter;
    expect(letter("  ärger")).toBe("Ä");
    expect(letter("\u{1F4DA} Books")).toBe("\u{1F4DA}");
    expect(letter("")).toBe("");
  });
});
