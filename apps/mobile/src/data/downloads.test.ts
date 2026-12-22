import { fold } from "@hootshelf/core";
import { eq } from "drizzle-orm";
import { describe, expect, test, vi } from "vitest";
import {
  allowMobileData,
  bytesInPlace,
  classifyDownloadError,
  type DownloadPlan,
  type DownloadTarget,
  declineAllDownloads,
  declineDownload,
  decodeJobMeta,
  downloadedFileNames,
  earlierDownload,
  encodeJobMeta,
  extraTrackFiles,
  fileToOpen,
  findDownload,
  forgetDownload,
  isDownloaded,
  keptAudiobookPartNames,
  listDownloads,
  mobileDataAllowed,
  namesOnDisk,
  opensHere,
  planAutomaticDownloads,
  pruneMissingDownloads,
  recordDownload,
  sweepDeletions,
  tracksToFetch,
  transferProgress,
  withoutHeld,
} from "./downloads.ts";
import { savePosition } from "./positions.ts";
import {
  audioTrack,
  book,
  bookFile,
  type LocalDb,
  meta,
  prepareLocalDb,
  reading,
} from "./schema.ts";
import { wipe } from "./sync.ts";
import { localCopy } from "./test/fixture.ts";
import { subscribe } from "./version.ts";

const me = "me";
let created = 0;

const addBook = (db: LocalDb, title: string) =>
  db
    .insert(book)
    .values({
      id: title,
      title,
      authors: [],
      sortAs: title,
      foldedTitle: fold(title),
      foldedSortKey: fold(title),
      foldedSearchText: fold(title),
      sources: [],
      createdAt: 0,
    })
    .run();

/** The file's id is "<bookId>.<format>". */
const addFile = (
  db: LocalDb,
  bookId: string,
  format: "epub" | "pdf" | "audio",
  {
    size = 1000,
    sha256 = `sha:${bookId}.${format}:${size}`,
    isProtected = false,
  }: { size?: number; sha256?: string; isProtected?: boolean } = {},
) =>
  db
    .insert(bookFile)
    .values({
      id: `${bookId}.${format}`,
      bookId,
      format,
      path: `${bookId}.${format}`,
      size,
      sha256,
      isProtected,
      createdAt: 0,
    })
    .run();

/** A read-through newer than every one before. */
const setStatus = (
  db: LocalDb,
  bookId: string,
  status: "want" | "reading" | "read" | "abandoned",
  userId = me,
) =>
  db
    .insert(reading)
    .values({
      id: `${userId}:${bookId}:${++created}`,
      userId,
      bookId,
      status,
      startedOn: null,
      endedOn: null,
      createdAt: created,
    })
    .run();

const target = (
  fileId: string,
  size = 1000,
  sha256: string | null = `sha:${fileId}:${size}`,
): DownloadTarget => {
  const [bookId = "", format] = fileId.split(".");
  return {
    fileId,
    bookId,
    format: format as "epub" | "pdf" | "audio",
    size,
    sha256,
  };
};
const plan = (db: LocalDb) => planAutomaticDownloads(db, me);
const fetched = (db: LocalDb) => plan(db).fetch.map((f) => f.fileId);

test("picks one file per book being read", () => {
  const db = localCopy();
  for (const title of [
    "both",
    "pdfOnly",
    "locked",
    "lockedOnly",
    "noFile",
    "theirs",
    "wanted",
  ])
    addBook(db, title);
  addFile(db, "both", "epub");
  addFile(db, "both", "pdf");
  addFile(db, "pdfOnly", "pdf");
  addFile(db, "locked", "epub", { isProtected: true });
  addFile(db, "locked", "pdf");
  addFile(db, "lockedOnly", "epub", { isProtected: true });
  addFile(db, "theirs", "epub");
  addFile(db, "wanted", "epub");
  for (const title of ["both", "pdfOnly", "locked", "lockedOnly", "noFile"])
    setStatus(db, title, "reading");
  setStatus(db, "theirs", "reading", "someone else");
  setStatus(db, "wanted", "want");

  // Newest read-through first, as the Reading tab lists them.
  expect(fetched(db)).toEqual(["locked.pdf", "pdfOnly.pdf", "both.epub"]);
  expect(plan(db).fetch[2]).toEqual({ ...target("both.epub"), how: "auto" });
  expect(plan(db).remove).toEqual([]);
});

test("prefers the file read last among those that open here", () => {
  const db = localCopy();
  addBook(db, "both");
  addFile(db, "both", "epub");
  addFile(db, "both", "pdf");
  setStatus(db, "both", "reading");
  savePosition(db, "both.pdf", { locator: "p", fraction: 0.5 }, 2000);
  savePosition(db, "both.epub", { locator: "e", fraction: 0.4 }, 1000);
  expect(fetched(db)).toEqual(["both.pdf"]);
});

test("fetches nothing twice and removes automatic files of books no longer being read", () => {
  const db = localCopy();
  for (const title of ["reading", "finished", "abandoned", "kept"]) {
    addBook(db, title);
    addFile(db, title, "epub");
  }
  setStatus(db, "reading", "reading");
  setStatus(db, "finished", "read");
  setStatus(db, "abandoned", "abandoned");
  for (const title of ["reading", "finished", "abandoned"]) {
    recordDownload(db, { ...target(`${title}.epub`), how: "auto" });
  }
  recordDownload(db, { ...target("kept.epub"), how: "hand" });
  expect(plan(db)).toEqual({
    fetch: [],
    remove: ["abandoned.epub", "finished.epub"],
  });
});

test("removes a download whose file left the library", () => {
  const db = localCopy();
  recordDownload(db, { ...target("gone.epub"), how: "hand" });
  expect(plan(db).remove).toEqual(["gone.epub"]);
});

test("fetches a replaced file again and keeps how it came", () => {
  const db = localCopy();
  addBook(db, "byHand");
  addFile(db, "byHand", "epub", { size: 1200 });
  recordDownload(db, { ...target("byHand.epub", 1000), how: "hand" });
  addBook(db, "byItself");
  addFile(db, "byItself", "epub", { size: 1500 });
  setStatus(db, "byItself", "reading");
  recordDownload(db, { ...target("byItself.epub", 1000), how: "auto" });
  expect(plan(db)).toEqual({
    fetch: [
      { ...target("byHand.epub", 1200), how: "hand" },
      { ...target("byItself.epub", 1500), how: "auto" },
    ],
    remove: [],
  });
});

test("detects a same-size e-book or audiobook replacement via sha256", () => {
  const db = localCopy();
  addBook(db, "sameSize");
  addFile(db, "sameSize", "epub", { size: 1000, sha256: "hash-v2" });
  recordDownload(db, {
    ...target("sameSize.epub", 1000, "hash-v1"),
    how: "hand",
  });
  addBook(db, "sameSizeAudio");
  addFile(db, "sameSizeAudio", "audio", { size: 5000, sha256: "audio-v2" });
  setStatus(db, "sameSizeAudio", "reading");
  recordDownload(db, {
    ...target("sameSizeAudio.audio", 5000, "audio-v1"),
    how: "auto",
  });
  addBook(db, "legacyUnchanged");
  addFile(db, "legacyUnchanged", "epub", { size: 1000, sha256: "hash-v1" });
  recordDownload(db, {
    ...target("legacyUnchanged.epub", 1000, null),
    how: "hand",
  });

  expect(plan(db)).toEqual({
    fetch: [
      { ...target("sameSize.epub", 1000, "hash-v2"), how: "hand" },
      { ...target("sameSizeAudio.audio", 5000, "audio-v2"), how: "auto" },
    ],
    remove: [],
  });
});

test("keeps a removed download off the device while the book is being read", () => {
  const db = localCopy();
  addBook(db, "book");
  addFile(db, "book", "epub");
  addFile(db, "book", "pdf");
  setStatus(db, "book", "reading");
  recordDownload(db, { ...target("book.epub"), how: "auto" });
  declineDownload(db, target("book.epub"));
  expect(isDownloaded(db, "book.epub")).toBe(false);
  expect(listDownloads(db).items).toEqual([]);
  // Nor does the other format come instead.
  savePosition(db, "book.pdf", { locator: "p", fraction: 0.5 }, 1000);
  expect(plan(db)).toEqual({ fetch: [], remove: [] });

  db.update(reading).set({ status: "read" }).run();
  expect(plan(db).remove).toEqual(["book.epub"]);
  forgetDownload(db, "book.epub");
  setStatus(db, "book", "reading");
  expect(fetched(db)).toEqual(["book.pdf"]);
});

test("declines a file that has no row yet", () => {
  const db = localCopy();
  addBook(db, "book");
  addFile(db, "book", "epub");
  setStatus(db, "book", "reading");
  declineDownload(db, target("book.epub"), 5);
  expect(isDownloaded(db, "book.epub")).toBe(false);
  expect(findDownload(db, "book.epub")).toMatchObject({
    how: "declined",
    size: 0,
    downloadedAt: 5,
  });
  expect(plan(db)).toEqual({ fetch: [], remove: [] });
});

test("names the files that count as downloaded", () => {
  const db = localCopy();
  recordDownload(db, { ...target("a.epub"), how: "hand" });
  recordDownload(db, { ...target("b.pdf"), how: "auto" });
  declineDownload(db, target("b.pdf"));
  expect([...downloadedFileNames(db)]).toEqual(["a.epub.epub"]);
});

test("declines every download at once", () => {
  const db = localCopy();
  recordDownload(db, { ...target("a.epub"), how: "hand" });
  recordDownload(db, { ...target("b.pdf"), how: "auto" });
  declineAllDownloads(db);
  expect(isDownloaded(db, "a.epub")).toBe(false);
  expect(isDownloaded(db, "b.pdf")).toBe(false);
});

test("records how a file came, and by hand wins", () => {
  const db = localCopy();
  recordDownload(db, { ...target("a.epub", 900), how: "auto" }, 1);
  recordDownload(db, { ...target("a.epub", 1000), how: "hand" }, 2);
  recordDownload(db, { ...target("a.epub", 1100), how: "auto" }, 3);
  expect(findDownload(db, "a.epub")).toEqual({
    fileId: "a.epub",
    bookId: "a",
    format: "epub",
    how: "hand",
    size: 1100,
    sha256: "sha:a.epub:1100",
    downloadedAt: 3,
  });
  expect(isDownloaded(db, "a.epub")).toBe(true);
  forgetDownload(db, "a.epub");
  expect(findDownload(db, "a.epub")).toBeNull();
});

test("lists downloads by title with their total", () => {
  const db = localCopy();
  for (const title of ["Zebra", "apple", "Mango"]) addBook(db, title);
  recordDownload(db, { ...target("Zebra.pdf", 2500), how: "auto" });
  recordDownload(db, { ...target("apple.epub", 1000), how: "hand" });
  recordDownload(db, { ...target("Mango.epub"), how: "auto" });
  declineDownload(db, target("Mango.epub"));
  expect(listDownloads(db)).toEqual({
    items: [
      {
        fileId: "apple.epub",
        bookId: "apple",
        format: "epub",
        size: 1000,
        title: "apple",
        how: "hand",
      },
      {
        fileId: "Zebra.pdf",
        bookId: "Zebra",
        format: "pdf",
        size: 2500,
        title: "Zebra",
        how: "auto",
      },
    ],
    totalSize: 3500,
  });
});

test("allows mobile data only when switched on", () => {
  const db = localCopy();
  expect(mobileDataAllowed(db)).toBe(false);
  allowMobileData(db, true);
  expect(mobileDataAllowed(db)).toBe(true);
  allowMobileData(db, false);
  expect(mobileDataAllowed(db)).toBe(false);
});

test("survives a new app changing the copy, and goes with a wipe", () => {
  const db = localCopy();
  recordDownload(db, { ...target("a.epub"), how: "hand" });
  allowMobileData(db, true);
  db.update(meta)
    .set({ value: "tables of an older app" })
    .where(eq(meta.key, "schema"))
    .run();
  prepareLocalDb(db);
  expect(isDownloaded(db, "a.epub")).toBe(true);
  expect(mobileDataAllowed(db)).toBe(true);
  wipe(db);
  expect(isDownloaded(db, "a.epub")).toBe(false);
  expect(mobileDataAllowed(db)).toBe(false);
});

test("opens the EPUB of a book that has one", () => {
  const db = localCopy();
  addBook(db, "Dune");
  addFile(db, "Dune", "epub");
  expect(fileToOpen(db, "Dune")).toEqual({
    fileId: "Dune.epub",
    bookId: "Dune",
    format: "epub",
    size: 1000,
    sha256: "sha:Dune.epub:1000",
  });
});

test("opens nothing for a copy-protected EPUB alone", () => {
  const db = localCopy();
  addBook(db, "Dune");
  addFile(db, "Dune", "epub", { isProtected: true });
  expect(fileToOpen(db, "Dune")).toBe(null);
});

test("opens the file read last among those that open here", () => {
  const db = localCopy();
  addBook(db, "Dune");
  addFile(db, "Dune", "epub");
  addFile(db, "Dune", "pdf");
  savePosition(db, "Dune.epub", { locator: "{}", fraction: 0.1 }, 1000);
  savePosition(db, "Dune.pdf", { locator: "{}", fraction: 0.2 }, 2000);
  expect(fileToOpen(db, "Dune")?.fileId).toBe("Dune.pdf");
});

test("opens nothing for a book without files", () => {
  const db = localCopy();
  addBook(db, "Dune");
  expect(fileToOpen(db, "Dune")).toBe(null);
});

test("knows which files open here", () => {
  expect([
    opensHere({ format: "epub", isProtected: false }),
    opensHere({ format: "epub", isProtected: true }),
    opensHere({ format: "pdf", isProtected: false }),
    opensHere({ format: "audio", isProtected: true }),
  ]).toEqual([true, false, true, true]);
});

test("leaves a held file out of the plan", () => {
  const plan: DownloadPlan = {
    fetch: [
      { ...target("a.epub"), how: "auto" },
      { ...target("b.epub"), how: "hand" },
    ],
    remove: ["a.epub", "c.epub"],
  };
  expect(withoutHeld(plan, new Set(["a.epub"]))).toEqual({
    fetch: [{ ...target("b.epub"), how: "hand" }],
    remove: ["c.epub"],
  });
  expect(withoutHeld(plan, new Set())).toEqual(plan);
});

test("fetches the audiobook of a book being read that has only one, and the EPUB when both exist", () => {
  const db = localCopy();
  for (const title of ["mixed", "audioOnly"]) {
    addBook(db, title);
    setStatus(db, title, "reading");
  }
  addFile(db, "mixed", "epub");
  addFile(db, "mixed", "audio");
  addFile(db, "audioOnly", "audio", { size: 5000 });
  expect(fetched(db)).toEqual(["audioOnly.audio", "mixed.epub"]);
  expect(plan(db).fetch[0]).toEqual({
    ...target("audioOnly.audio", 5000),
    how: "auto",
  });
});

test("opens the audiobook read last, and the EPUB, then the PDF, then the audiobook without a position", () => {
  const db = localCopy();
  addBook(db, "Dune");
  addFile(db, "Dune", "audio");
  expect(fileToOpen(db, "Dune")?.fileId).toBe("Dune.audio");
  addFile(db, "Dune", "pdf");
  expect(fileToOpen(db, "Dune")?.fileId).toBe("Dune.pdf");
  addFile(db, "Dune", "epub");
  expect(fileToOpen(db, "Dune")?.fileId).toBe("Dune.epub");
  savePosition(db, "Dune.epub", { locator: "{}", fraction: 0.2 }, 1000);
  savePosition(db, "Dune.audio", { locator: "{}", fraction: 0.2 }, 2000);
  expect(fileToOpen(db, "Dune")).toMatchObject({
    fileId: "Dune.audio",
    format: "audio",
  });
  savePosition(db, "Dune.pdf", { locator: "{}", fraction: 0.2 }, 3000);
  expect(fileToOpen(db, "Dune")?.fileId).toBe("Dune.pdf");
});

test("keeps the file read last for a book being read, the audiobook included", () => {
  const db = localCopy();
  addBook(db, "Dune");
  addFile(db, "Dune", "epub");
  addFile(db, "Dune", "audio");
  setStatus(db, "Dune", "reading");
  savePosition(db, "Dune.audio", { locator: "{}", fraction: 0.2 }, 2000);
  expect(fetched(db)).toEqual(["Dune.audio"]);
});

test("fetches a replaced audiobook again as a whole, and removes one that left", () => {
  const db = localCopy();
  addBook(db, "Story");
  addFile(db, "Story", "audio", { size: 9000 });
  recordDownload(db, { ...target("Story.audio", 7000), how: "hand" });
  recordDownload(db, { ...target("Gone.audio", 7000), how: "hand" });
  expect(plan(db)).toEqual({
    fetch: [{ ...target("Story.audio", 9000), how: "hand" }],
    remove: ["Gone.audio"],
  });
});

test("names a downloaded audiobook by its file id, a file by id and format", () => {
  const db = localCopy();
  recordDownload(db, { ...target("a.audio", 3000), how: "hand" });
  recordDownload(db, { ...target("b.epub"), how: "auto" });
  recordDownload(db, { ...target("c.audio"), how: "auto" });
  declineDownload(db, target("c.audio"));
  expect([...downloadedFileNames(db)].sort()).toEqual(
    ["a.audio", "b.epub.epub"].sort(),
  );
});

describe("which tracks still need fetching", () => {
  const tracks = [
    { position: 0, size: 100, ext: "mp3", sha256: "hash-0" },
    { position: 1, size: 200, ext: "m4a", sha256: "hash-1" },
  ];

  test("all of them with nothing on disk", () => {
    expect(tracksToFetch(tracks, [])).toEqual(tracks);
  });

  test("the second after the first is complete", () => {
    expect(
      tracksToFetch(tracks, [{ name: "0.mp3", size: 100, sha256: "hash-0" }]),
    ).toEqual([tracks[1]]);
  });

  test("a track of another size", () => {
    expect(
      tracksToFetch(tracks, [
        { name: "0.mp3", size: 60 },
        { name: "1.m4a", size: 200 },
      ]),
    ).toEqual([tracks[0]]);
  });

  test("a same-size track with a different sha256", () => {
    expect(
      tracksToFetch(tracks, [
        { name: "0.mp3", size: 100, sha256: "old-hash-0" },
        { name: "1.m4a", size: 200, sha256: "hash-1" },
      ]),
    ).toEqual([tracks[0]]);
  });

  test("a track whose file has another extension", () => {
    expect(
      tracksToFetch(tracks, [
        { name: "0.mp3", size: 100, sha256: "hash-0" },
        { name: "1.mp3", size: 200, sha256: "hash-1" },
      ]),
    ).toEqual([tracks[1]]);
  });
});

describe("pruning missing downloads from SQLite", () => {
  const addTracks = (
    db: LocalDb,
    fileId: string,
    tracks: { position: number; path: string; size?: number }[],
  ) => {
    for (const track of tracks) {
      db.insert(audioTrack)
        .values({
          id: `${fileId}:${track.position}`,
          fileId,
          position: track.position,
          title: `Track ${track.position}`,
          path: track.path,
          duration: 60_000,
          size: track.size ?? 100,
          sha256: `sha:${fileId}:${track.position}`,
        })
        .run();
    }
  };

  test("deletes missing e-book rows, notifies subscribers, and lets automatic downloads re-fetch them", () => {
    const db = localCopy();
    addBook(db, "Restored");
    addFile(db, "Restored", "epub");
    setStatus(db, "Restored", "reading");
    recordDownload(db, { ...target("Restored.epub"), how: "auto" });

    addBook(db, "Present");
    addFile(db, "Present", "epub");
    recordDownload(db, { ...target("Present.epub"), how: "hand" });

    addBook(db, "Declined");
    addFile(db, "Declined", "epub");
    declineDownload(db, target("Declined.epub"));

    const listener = vi.fn();
    const unsub = subscribe(listener);
    try {
      const pruned = pruneMissingDownloads(db, {
        hasFile: (name) => name === "Present.epub.epub",
        hasFolder: () => false,
      });
      expect(pruned).toEqual(["Restored.epub"]);
      expect(listener).toHaveBeenCalledTimes(1);
      expect(isDownloaded(db, "Restored.epub")).toBe(false);
      expect(findDownload(db, "Restored.epub")).toBeNull();
      expect(isDownloaded(db, "Present.epub")).toBe(true);
      expect(findDownload(db, "Declined.epub")?.how).toBe("declined");
      expect(fetched(db)).toEqual(["Restored.epub"]);
    } finally {
      unsub();
    }
  });

  test("keeps a replaced audiobook whose folder exists for an update, and prunes a missing folder", () => {
    const db = localCopy();
    addBook(db, "NoFolder");
    addFile(db, "NoFolder", "audio", { size: 1000, sha256: "v1" });
    addTracks(db, "NoFolder.audio", [{ position: 0, path: "01.mp3" }]);
    recordDownload(db, {
      ...target("NoFolder.audio", 1000, "v1"),
      how: "hand",
    });

    addBook(db, "Replaced");
    addFile(db, "Replaced", "audio", { size: 1200, sha256: "v2" });
    // New split into tracks in the local copy after a pull.
    addTracks(db, "Replaced.audio", [
      { position: 0, path: "01.m4a" },
      { position: 1, path: "02.m4a" },
      { position: 2, path: "03.m4a" },
    ]);
    recordDownload(db, {
      ...target("Replaced.audio", 1000, "v1"),
      how: "hand",
    });

    addBook(db, "Present");
    addFile(db, "Present", "audio", { size: 1000, sha256: "v1" });
    addTracks(db, "Present.audio", [{ position: 0, path: "01.mp3" }]);
    recordDownload(db, {
      ...target("Present.audio", 1000, "v1"),
      how: "hand",
    });

    const pruned = pruneMissingDownloads(db, {
      hasFile: () => false,
      hasFolder: (name) =>
        name === "Replaced.audio" || name === "Present.audio",
    });
    expect(pruned).toEqual(["NoFolder.audio"]);
    expect(isDownloaded(db, "NoFolder.audio")).toBe(false);
    expect(isDownloaded(db, "Replaced.audio")).toBe(true);
    expect(isDownloaded(db, "Present.audio")).toBe(true);
    expect([...downloadedFileNames(db)].sort()).toEqual([
      "Present.audio",
      "Replaced.audio",
    ]);
    expect(plan(db)).toEqual({
      fetch: [{ ...target("Replaced.audio", 1200, "v2"), how: "hand" }],
      remove: [],
    });
  });

  test("does not notify subscribers when every downloaded file is present on disk", () => {
    const db = localCopy();
    addBook(db, "Present");
    addFile(db, "Present", "epub");
    recordDownload(db, { ...target("Present.epub"), how: "hand" });

    const listener = vi.fn();
    const unsub = subscribe(listener);
    try {
      expect(
        pruneMissingDownloads(db, {
          hasFile: (name) => name === "Present.epub.epub",
          hasFolder: () => false,
        }),
      ).toEqual([]);
      expect(listener).not.toHaveBeenCalled();
    } finally {
      unsub();
    }
  });
});

describe("cleaning stale files from an audiobook .part folder", () => {
  const tracks = [
    { position: 0, ext: "m4a" },
    { position: 1, ext: "m4a" },
  ];

  test("returns stale tracks with old extensions, extra positions, or leftover part files", () => {
    expect(
      extraTrackFiles(tracks, [
        "0.m4a",
        "1.m4a",
        "0.mp3",
        "2.m4a",
        "1.m4a.part",
      ]),
    ).toEqual(["0.mp3", "2.m4a", "1.m4a.part"]);
  });

  test("returns nothing when every entry matches an expected track", () => {
    expect(extraTrackFiles(tracks, ["0.m4a", "1.m4a"])).toEqual([]);
  });
});

describe("which audiobook .part folders survive the launch sweep", () => {
  const kept = (db: LocalDb) => [...keptAudiobookPartNames(db, me)].sort();

  test("keeps part folders for wanted audiobooks and updates, and ignores e-books", () => {
    const db = localCopy();
    for (const title of [
      "readingAudio",
      "readingEpub",
      "updatedHand",
      "updatedAuto",
      "upToDate",
    ]) {
      addBook(db, title);
    }
    addFile(db, "readingAudio", "audio");
    setStatus(db, "readingAudio", "reading");

    addFile(db, "readingEpub", "epub");
    setStatus(db, "readingEpub", "reading");

    addFile(db, "updatedHand", "audio", { size: 5000, sha256: "v2" });
    recordDownload(db, {
      ...target("updatedHand.audio", 5000, "v1"),
      how: "hand",
    });

    addFile(db, "updatedAuto", "audio", { size: 4000, sha256: "v2" });
    setStatus(db, "updatedAuto", "reading");
    recordDownload(db, {
      ...target("updatedAuto.audio", 4000, "v1"),
      how: "auto",
    });

    addFile(db, "upToDate", "audio", { size: 3000, sha256: "v1" });
    setStatus(db, "upToDate", "reading");
    recordDownload(db, {
      ...target("upToDate.audio", 3000, "v1"),
      how: "auto",
    });

    expect(kept(db)).toEqual([
      "readingAudio.audio.part",
      "updatedAuto.audio.part",
      "updatedHand.audio.part",
    ]);
  });

  test("drops part folders for files that left the copy or are no longer wanted", () => {
    const db = localCopy();
    for (const title of [
      "finished",
      "abandoned",
      "wanted",
      "declined",
      "theirs",
      "pdfAndAudio",
    ]) {
      addBook(db, title);
      addFile(db, title, "audio");
    }
    setStatus(db, "finished", "read");
    setStatus(db, "abandoned", "abandoned");
    setStatus(db, "wanted", "want");
    setStatus(db, "declined", "reading");
    declineDownload(db, target("declined.audio"));
    setStatus(db, "theirs", "reading", "someone else");

    // File removed from the local copy, even if a hand download row remains.
    recordDownload(db, { ...target("gone.audio", 3000, "v1"), how: "hand" });

    // A book with both PDF and audio prefers the PDF.
    addFile(db, "pdfAndAudio", "pdf");
    setStatus(db, "pdfAndAudio", "reading");

    expect(kept(db)).toEqual([]);
  });
});

describe("classifying download transfer errors", () => {
  test("triggers onUnauthorized and returns cancelled on HTTP 401", () => {
    const onUnauthorized = vi.fn();
    expect(
      classifyDownloadError(
        new Error("Unable to download file: status 401"),
        onUnauthorized,
      ),
    ).toBe("cancelled");
    expect(onUnauthorized).toHaveBeenCalledTimes(1);
  });

  test("returns refused on other HTTP error statuses without expiring the session", () => {
    const onUnauthorized = vi.fn();
    expect(
      classifyDownloadError(
        new Error("Download failed with status 404"),
        onUnauthorized,
      ),
    ).toBe("refused");
    expect(
      classifyDownloadError(
        new Error("Download failed with status 403"),
        onUnauthorized,
      ),
    ).toBe("refused");
    expect(onUnauthorized).not.toHaveBeenCalled();
  });

  test.each([500, 502, 503, 408, 429])(
    "returns unreachable on a passing HTTP %i, which keeps the tracks fetched",
    (status) => {
      expect(
        classifyDownloadError(new Error(`status ${status}`), vi.fn()),
      ).toBe("unreachable");
    },
  );

  test("returns unreachable on network errors without a status", () => {
    const onUnauthorized = vi.fn();
    expect(
      classifyDownloadError(
        new Error("The Internet connection appears to be offline."),
        onUnauthorized,
      ),
    ).toBe("unreachable");
    expect(onUnauthorized).not.toHaveBeenCalled();
  });
});

describe("a background download's meta", () => {
  const meta = {
    target: {
      fileId: "f1",
      bookId: "b1",
      format: "audio" as const,
      size: 1200,
      sha256: "abc",
    },
    how: "hand" as const,
    part: "f1.part",
  };

  test("comes back as it was written", () => {
    expect(decodeJobMeta(encodeJobMeta(meta))).toEqual(meta);
  });

  test("is null for text this app did not write", () => {
    expect(decodeJobMeta("")).toBeNull();
    expect(decodeJobMeta("null")).toBeNull();
    expect(decodeJobMeta('{"target":{"fileId":"f1"}}')).toBeNull();
    expect(
      decodeJobMeta(encodeJobMeta({ ...meta, how: "later" as never })),
    ).toBeNull();
  });

  test("finds the download an earlier launch left with the system", () => {
    const jobs = [
      { id: "f0", meta: "another one" },
      { id: "f1", meta: encodeJobMeta(meta) },
    ];
    expect(earlierDownload(jobs, "f1")).toEqual(meta);
  });

  test("finds none for another file or an unreadable note", () => {
    expect(earlierDownload([], "f1")).toBeNull();
    expect(
      earlierDownload([{ id: "f2", meta: encodeJobMeta(meta) }], "f2"),
    ).toBeNull();
    expect(earlierDownload([{ id: "f1", meta: "" }], "f1")).toBeNull();
  });

  test("tells a refused native answer by its status", () => {
    const onUnauthorized = vi.fn();
    expect(classifyDownloadError(new Error("status 403"), onUnauthorized)).toBe(
      "refused",
    );
    expect(
      classifyDownloadError(
        new Error("network: The request timed out."),
        onUnauthorized,
      ),
    ).toBe("unreachable");
  });
});

describe("the download folder's decisions", () => {
  test("namesOnDisk tells files from folders", () => {
    const { files, folders } = namesOnDisk([
      { name: "a.epub", isFolder: false },
      { name: "b", isFolder: true },
      { name: "c.part", isFolder: false },
    ]);
    expect([...files]).toEqual(["a.epub", "c.part"]);
    expect([...folders]).toEqual(["b"]);
  });

  test("sweepDeletions keeps downloads, wanted part folders and running parts only", () => {
    expect(
      sweepDeletions(
        ["a.epub", "b", "b.part", "c.part", "d.epub.1.part", "stray.tmp"],
        {
          downloaded: new Set(["a.epub", "b"]),
          audiobookParts: new Set(["b.part"]),
          transferParts: ["d.epub.1.part"],
        },
      ),
    ).toEqual(["c.part", "stray.tmp"]);
  });

  test("sweepDeletions deletes everything when nothing is wanted", () => {
    expect(
      sweepDeletions(["x", "y"], {
        downloaded: new Set(),
        audiobookParts: new Set(),
        transferParts: [],
      }),
    ).toEqual(["x", "y"]);
  });

  test("transferProgress rounds to hundredths, caps at 1 and is 0 without a total", () => {
    expect(transferProgress(1, 3)).toBe(0.33);
    expect(transferProgress(5, 4)).toBe(1);
    expect(transferProgress(5, 0)).toBe(0);
    expect(transferProgress(0, 10)).toBe(0);
  });

  test("bytesInPlace counts the tracks that need no fetch", () => {
    const tracks = [{ size: 10 }, { size: 20 }, { size: 30 }];
    expect(bytesInPlace(tracks, tracks.slice(1, 2))).toBe(40);
    expect(bytesInPlace(tracks, [])).toBe(60);
    expect(bytesInPlace(tracks, tracks)).toBe(0);
  });
});
