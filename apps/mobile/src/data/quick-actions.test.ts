import { describe, expect, test } from "vitest";
import { declineDownload, recordDownload } from "./downloads.ts";
import { savePosition } from "./positions.ts";
import {
  buildQuickActions,
  quickActionHref,
  quickActionTargets,
  sameQuickActions,
} from "./quick-actions.ts";
import { book, bookFile, reading } from "./schema.ts";
import { wipe } from "./sync.ts";
import { localCopy } from "./test/fixture.ts";

const labels = {
  scan: "Scan a book",
  continueListening: "Continue listening",
  continueReading: "Continue reading",
};

function addBook(
  db: ReturnType<typeof localCopy>,
  id: string,
  title: string,
  files: {
    id: string;
    format: "epub" | "pdf" | "audio";
    isProtected?: boolean;
  }[],
) {
  db.insert(book)
    .values({
      id,
      title,
      subtitle: null,
      authors: ["Author"],
      narrators: [],
      sortAs: title,
      foldedTitle: title.toLowerCase(),
      foldedSortKey: title.toLowerCase(),
      foldedSearchText: title.toLowerCase(),
      description: null,
      pageCount: 200,
      duration: null,
      publishedYear: null,
      language: "en",
      coverPath: null,
      sources: [],
      genreId: null,
      seriesId: null,
      seriesPosition: null,
      createdAt: 1,
      createdBy: null,
    })
    .run();
  for (const file of files) {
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

function addReading(
  db: ReturnType<typeof localCopy>,
  id: string,
  bookId: string,
  userId: string,
  status: "reading" | "read" | "abandoned" | "want",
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
      createdAt: 1,
    })
    .run();
}

describe("quickActionTargets", () => {
  test("returns null for both when nothing has been read or listened to", () => {
    const db = localCopy();
    addBook(db, "b1", "Momo", [
      { id: "f-audio", format: "audio" },
      { id: "f-epub", format: "epub" },
    ]);
    recordDownload(db, {
      fileId: "f-audio",
      bookId: "b1",
      format: "audio",
      size: 1000,
      how: "hand",
    });
    recordDownload(db, {
      fileId: "f-epub",
      bookId: "b1",
      format: "epub",
      size: 1000,
      how: "hand",
    });
    expect(quickActionTargets(db, "me")).toEqual({
      listening: null,
      reading: null,
    });
  });

  test("picks the most recently reached audiobook and e-book on the device", () => {
    const db = localCopy();
    addBook(db, "b1", "Older Audio", [{ id: "a1", format: "audio" }]);
    addBook(db, "b2", "Newer Audio", [{ id: "a2", format: "audio" }]);
    addBook(db, "b3", "Older EPUB", [{ id: "e1", format: "epub" }]);
    addBook(db, "b4", "Newer PDF", [{ id: "p1", format: "pdf" }]);

    for (const [fileId, bookId, format] of [
      ["a1", "b1", "audio"],
      ["a2", "b2", "audio"],
      ["e1", "b3", "epub"],
      ["p1", "b4", "pdf"],
    ] as const) {
      recordDownload(db, { fileId, bookId, format, size: 1000, how: "auto" });
    }

    savePosition(db, "a1", { locator: "1000", fraction: 0.1 }, 100);
    savePosition(db, "a2", { locator: "2000", fraction: 0.2 }, 200);
    savePosition(db, "e1", { locator: "loc1", fraction: 0.3 }, 150);
    savePosition(db, "p1", { locator: "42", fraction: 0.4 }, 300);

    expect(quickActionTargets(db, "me")).toEqual({
      listening: { bookId: "b2", fileId: "a2", title: "Newer Audio" },
      reading: { bookId: "b4", fileId: "p1", title: "Newer PDF" },
    });
  });

  test("ignores files not downloaded, declined downloads, and copy-protected EPUBs", () => {
    const db = localCopy();
    addBook(db, "b1", "Not Downloaded", [{ id: "a1", format: "audio" }]);
    addBook(db, "b2", "Declined", [{ id: "e1", format: "epub" }]);
    addBook(db, "b3", "Protected", [
      { id: "e2", format: "epub", isProtected: true },
    ]);
    addBook(db, "b4", "Available", [{ id: "e3", format: "epub" }]);

    declineDownload(db, {
      fileId: "e1",
      bookId: "b2",
      format: "epub",
      size: 1000,
    });
    recordDownload(db, {
      fileId: "e2",
      bookId: "b3",
      format: "epub",
      size: 1000,
      how: "hand",
    });
    recordDownload(db, {
      fileId: "e3",
      bookId: "b4",
      format: "epub",
      size: 1000,
      how: "hand",
    });

    savePosition(db, "a1", { locator: "1000", fraction: 0.1 }, 500);
    savePosition(db, "e1", { locator: "loc1", fraction: 0.2 }, 400);
    savePosition(db, "e2", { locator: "loc2", fraction: 0.3 }, 300);
    savePosition(db, "e3", { locator: "loc3", fraction: 0.4 }, 200);

    expect(quickActionTargets(db, "me")).toEqual({
      listening: null,
      reading: { bookId: "b4", fileId: "e3", title: "Available" },
    });
  });

  test("offers an audiobook being listened to that is not on the device", () => {
    const db = localCopy();
    addBook(db, "b1", "Finished", [{ id: "a1", format: "audio" }]);
    addBook(db, "b2", "Being Listened To", [
      { id: "a2", format: "audio" },
      { id: "e2", format: "epub" },
    ]);
    addReading(db, "r1", "b1", "me", "read");
    addReading(db, "r2", "b2", "me", "reading");
    savePosition(db, "a1", { locator: "1000", fraction: 1 }, 300);
    savePosition(db, "e2", { locator: "loc", fraction: 0.1 }, 200);
    savePosition(db, "a2", { locator: "1000", fraction: 0.1 }, 100);

    expect(quickActionTargets(db, "me")).toEqual({
      listening: { bookId: "b2", fileId: "a2", title: "Being Listened To" },
      reading: null,
    });
  });

  test("prefers a book being read over one only looked at", () => {
    const db = localCopy();
    addBook(db, "b1", "Being Read", [{ id: "e1", format: "epub" }]);
    addBook(db, "b2", "Just Looking", [{ id: "e2", format: "epub" }]);
    recordDownload(db, {
      fileId: "e1",
      bookId: "b1",
      format: "epub",
      size: 1000,
      how: "hand",
    });
    recordDownload(db, {
      fileId: "e2",
      bookId: "b2",
      format: "epub",
      size: 1000,
      how: "hand",
    });
    savePosition(db, "e1", { locator: "loc1", fraction: 0.2 }, 100);
    savePosition(db, "e2", { locator: "loc2", fraction: 0.3 }, 300);
    addReading(db, "r1", "b1", "me", "reading");

    expect(quickActionTargets(db, "me").reading).toEqual({
      bookId: "b1",
      fileId: "e1",
      title: "Being Read",
    });
  });

  test("ignores books another person is reading and falls back to the newest e-book", () => {
    const db = localCopy();
    addBook(db, "b1", "Older", [{ id: "e1", format: "epub" }]);
    addBook(db, "b2", "Newer, Read By Someone Else", [
      { id: "e2", format: "epub" },
    ]);
    for (const fileId of ["e1", "e2"]) {
      recordDownload(db, {
        fileId,
        bookId: fileId === "e1" ? "b1" : "b2",
        format: "epub",
        size: 1000,
        how: "hand",
      });
    }
    savePosition(db, "e1", { locator: "loc1", fraction: 0.2 }, 100);
    savePosition(db, "e2", { locator: "loc2", fraction: 0.3 }, 300);
    addReading(db, "r1", "b2", "someone-else", "reading");
    addReading(db, "r2", "b1", "me", "want");

    expect(quickActionTargets(db, "me").reading).toEqual({
      bookId: "b2",
      fileId: "e2",
      title: "Newer, Read By Someone Else",
    });
  });

  test("clears both after signing out wipes the local copy", () => {
    const db = localCopy();
    addBook(db, "b1", "Dune", [{ id: "a1", format: "audio" }]);
    recordDownload(db, {
      fileId: "a1",
      bookId: "b1",
      format: "audio",
      size: 1000,
      how: "hand",
    });
    savePosition(db, "a1", { locator: "500", fraction: 0.1 }, 100);
    expect(quickActionTargets(db, "me").listening?.title).toBe("Dune");

    wipe(db);
    expect(quickActionTargets(db, "me")).toEqual({
      listening: null,
      reading: null,
    });
  });
});

describe("buildQuickActions and quickActionHref", () => {
  test("includes only Scan when signed out", () => {
    const items = buildQuickActions(null, labels);
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({
      id: "scan",
      title: "Scan a book",
      url: "hootshelf://scan",
    });
  });

  test("builds all three items with book titles in subtitles and valid hootshelf:// URLs", () => {
    const items = buildQuickActions(
      {
        listening: { bookId: "b1", fileId: "f1", title: "The Hobbit" },
        reading: { bookId: "b2", fileId: "f2", title: "Momo" },
      },
      labels,
    );
    expect(items.map((item) => item.id)).toEqual([
      "scan",
      "continue-listening",
      "continue-reading",
    ]);
    expect(items[1]).toMatchObject({
      title: "Continue listening",
      subtitle: "The Hobbit",
      url: "hootshelf://player?bookId=b1&fileId=f1",
    });
    expect(items[2]).toMatchObject({
      title: "Continue reading",
      subtitle: "Momo",
      url: "hootshelf://read?bookId=b2&fileId=f2",
    });
    expect(items.map((item) => quickActionHref(item.url))).toEqual([
      "/scan",
      "/player?bookId=b1&fileId=f1",
      "/read?bookId=b2&fileId=f2",
    ]);
  });

  test("rejects unknown or incomplete quick-action URLs", () => {
    for (const url of [
      "",
      "https://example.com/scan",
      "hootshelf://other",
      "hootshelf://player",
      "hootshelf://player?bookId=b1",
      "hootshelf://read?fileId=f1",
      "hootshelf://read?bookId=&fileId=f1",
    ]) {
      expect(quickActionHref(url), url).toBe(null);
    }
  });

  test("compares quick-action lists for equality", () => {
    const a = buildQuickActions(
      {
        listening: { bookId: "b1", fileId: "f1", title: "The Hobbit" },
        reading: null,
      },
      labels,
    );
    const b = buildQuickActions(
      {
        listening: { bookId: "b1", fileId: "f1", title: "The Hobbit" },
        reading: null,
      },
      labels,
    );
    const c = buildQuickActions(null, labels);
    expect(sameQuickActions(a, b)).toBe(true);
    expect(sameQuickActions(a, c)).toBe(false);
  });
});
