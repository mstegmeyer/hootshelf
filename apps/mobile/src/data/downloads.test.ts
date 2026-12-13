import { eq } from "drizzle-orm";
import { expect, test } from "vitest";
import {
  allowMobileData,
  type DownloadPlan,
  type DownloadTarget,
  declineAllDownloads,
  declineDownload,
  downloadedFileNames,
  fileToOpen,
  findDownload,
  forgetDownload,
  isDownloaded,
  listDownloads,
  mobileDataAllowed,
  opensHere,
  planAutomaticDownloads,
  recordDownload,
  withoutHeld,
} from "./downloads.ts";
import { fold } from "./fold.ts";
import { savePosition } from "./positions.ts";
import {
  book,
  bookFile,
  type LocalDb,
  meta,
  prepareLocalDb,
  reading,
} from "./schema.ts";
import { wipe } from "./sync.ts";
import { localCopy } from "./test/fixture.ts";

const me = "me";
let created = 0;

const addBook = (db: LocalDb, title: string) =>
  db
    .insert(book)
    .values({
      id: title,
      title,
      authors: [],
      sortKey: title,
      foldedTitle: fold(title),
      foldedSortKey: fold(title),
      foldedSearchText: fold(title),
      createdAt: 0,
    })
    .run();

/** The file's id is "<bookId>.<format>". */
const addFile = (
  db: LocalDb,
  bookId: string,
  format: "epub" | "pdf" | "audio",
  { size = 1000, isProtected = false } = {},
) =>
  db
    .insert(bookFile)
    .values({
      id: `${bookId}.${format}`,
      bookId,
      format,
      path: `${bookId}.${format}`,
      size,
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

const target = (fileId: string, size = 1000): DownloadTarget => {
  const [bookId = "", format] = fileId.split(".");
  return { fileId, bookId, format: format as "epub" | "pdf", size };
};
const plan = (db: LocalDb, opensPdf = true) =>
  planAutomaticDownloads(db, me, { opensPdf });
const fetched = (db: LocalDb, opensPdf = true) =>
  plan(db, opensPdf).fetch.map((f) => f.fileId);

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
  expect(fetched(db, false)).toEqual([
    "locked.pdf",
    "pdfOnly.pdf",
    "both.epub",
  ]);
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
  expect(fetched(db, true)).toEqual(["both.pdf"]);
  expect(fetched(db, false)).toEqual(["both.epub"]);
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
      { ...target("apple.epub", 1000), title: "apple", how: "hand" },
      { ...target("Zebra.pdf", 2500), title: "Zebra", how: "auto" },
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

test("survives a new app dropping the copy, and goes with a wipe", () => {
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

const pdfToo = { opensPdf: true };
const noPdf = { opensPdf: false };

test("opens the EPUB of a book that has one", () => {
  const db = localCopy();
  addBook(db, "Dune");
  addFile(db, "Dune", "epub");
  expect(fileToOpen(db, "Dune", noPdf)).toEqual({
    fileId: "Dune.epub",
    bookId: "Dune",
    format: "epub",
    size: 1000,
  });
});

test("opens nothing for a copy-protected EPUB alone", () => {
  const db = localCopy();
  addBook(db, "Dune");
  addFile(db, "Dune", "epub", { isProtected: true });
  expect(fileToOpen(db, "Dune", pdfToo)).toBe(null);
});

test("opens a PDF only where PDFs open", () => {
  const db = localCopy();
  addBook(db, "Dune");
  addFile(db, "Dune", "pdf");
  expect(fileToOpen(db, "Dune", noPdf)).toBe(null);
  expect(fileToOpen(db, "Dune", pdfToo)?.fileId).toBe("Dune.pdf");
});

test("opens the file read last among those that open here", () => {
  const db = localCopy();
  addBook(db, "Dune");
  addFile(db, "Dune", "epub");
  addFile(db, "Dune", "pdf");
  savePosition(db, "Dune.epub", { locator: "{}", fraction: 0.1 }, 1000);
  savePosition(db, "Dune.pdf", { locator: "{}", fraction: 0.2 }, 2000);
  expect(fileToOpen(db, "Dune", pdfToo)?.fileId).toBe("Dune.pdf");
  expect(fileToOpen(db, "Dune", noPdf)?.fileId).toBe("Dune.epub");
});

test("opens nothing for a book without files", () => {
  const db = localCopy();
  addBook(db, "Dune");
  expect(fileToOpen(db, "Dune", pdfToo)).toBe(null);
});

test("knows which files open here", () => {
  expect([
    opensHere({ format: "epub", isProtected: false }, noPdf),
    opensHere({ format: "epub", isProtected: true }, pdfToo),
    opensHere({ format: "pdf", isProtected: false }, noPdf),
    opensHere({ format: "pdf", isProtected: false }, pdfToo),
  ]).toEqual([true, false, false, true]);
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

test("an audiobook is never fetched, beside an EPUB or alone", () => {
  const db = localCopy();
  for (const title of ["mixed", "audioOnly"]) {
    addBook(db, title);
    setStatus(db, title, "reading");
  }
  addFile(db, "mixed", "epub");
  addFile(db, "mixed", "audio");
  addFile(db, "audioOnly", "audio");
  expect(fetched(db)).toEqual(["mixed.epub"]);
  expect(fetched(db, false)).toEqual(["mixed.epub"]);
});

test("opens nothing for an audiobook, even one read last", () => {
  const db = localCopy();
  addBook(db, "Dune");
  addFile(db, "Dune", "audio");
  savePosition(db, "Dune.audio", { locator: "{}", fraction: 0.2 }, 2000);
  expect(fileToOpen(db, "Dune", pdfToo)).toBe(null);
  addFile(db, "Dune", "epub");
  expect(fileToOpen(db, "Dune", pdfToo)?.fileId).toBe("Dune.epub");
});

test("an audiobook does not open here", () => {
  expect(
    opensHere({ format: "audio", isProtected: false }, { opensPdf: true }),
  ).toBe(false);
});
