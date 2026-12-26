import {
  clock,
  coverColorIndex,
  fromIsoDate,
  reachedPercent,
} from "@hootshelf/core";
import { and, eq, inArray, max } from "drizzle-orm";
import { coverCloths } from "../theme.ts";
import { fileToOpen, isDownloaded } from "./downloads.ts";
import { fileRouteUrl } from "./quick-actions.ts";
import { listCurrent } from "./reading.ts";
import {
  bookFile,
  type LocalDb,
  reading,
  readingPosition,
  readingProgress,
} from "./schema.ts";

/** How many books the medium widget shows; the small one shows the first. */
export const widgetBookCount = 3;

export type WidgetBook = {
  bookId: string;
  title: string;
  authors: string[];
  page: number | null;
  time: number | null;
  pageCount: number | null;
  duration: number | null;
  thumbnailUrl: string | null;
  /** The file a tap opens: the audiobook, or an e-book on the device; else the book's page. */
  open: { route: "read" | "player"; fileId: string } | null;
  /** When the person last did something with the book, in milliseconds. */
  activeAt: number;
};

/**
 * The books `userId` is reading now, most recently active first: the latest
 * of the read-through's start, its newest progress entry (from the start of
 * that day) and the newest place saved in one of the book's files.
 */
export function widgetBooks(db: LocalDb, userId: string): WidgetBook[] {
  const { items } = listCurrent(db, userId);
  if (items.length === 0) return [];
  const bookIds = items.map((item) => item.book.id);
  const readingIds = items.map((item) => item.id);

  const placedAt = new Map(
    db
      .select({ bookId: bookFile.bookId, at: max(readingPosition.reachedAt) })
      .from(readingPosition)
      .innerJoin(bookFile, eq(bookFile.id, readingPosition.fileId))
      .where(inArray(bookFile.bookId, bookIds))
      .groupBy(bookFile.bookId)
      .all()
      .map((row) => [row.bookId, row.at ?? 0]),
  );
  const loggedOn = new Map(
    db
      .select({
        readingId: readingProgress.readingId,
        on: max(readingProgress.date),
      })
      .from(readingProgress)
      .where(inArray(readingProgress.readingId, readingIds))
      .groupBy(readingProgress.readingId)
      .all()
      .map((row) => [row.readingId, row.on]),
  );
  const startedAt = new Map(
    db
      .select({ id: reading.id, at: reading.createdAt })
      .from(reading)
      .where(and(eq(reading.userId, userId), inArray(reading.id, readingIds)))
      .all()
      .map((row) => [row.id, row.at]),
  );

  return items
    .map((item) => {
      const day = loggedOn.get(item.id);
      const activeAt = Math.max(
        startedAt.get(item.id) ?? 0,
        day ? fromIsoDate(day).getTime() : 0,
        placedAt.get(item.book.id) ?? 0,
      );
      const file = fileToOpen(db, item.book.id);
      const open =
        file && (file.format === "audio" || isDownloaded(db, file.fileId))
          ? {
              route:
                file.format === "audio"
                  ? ("player" as const)
                  : ("read" as const),
              fileId: file.fileId,
            }
          : null;
      return {
        bookId: item.book.id,
        title: item.book.title,
        authors: item.book.authors,
        page: item.page,
        time: item.time,
        pageCount: item.book.pageCount,
        duration: item.book.duration,
        thumbnailUrl: item.book.thumbnailUrl,
        open,
        activeAt,
      };
    })
    .sort((a, b) => b.activeAt - a.activeAt || a.title.localeCompare(b.title))
    .slice(0, widgetBookCount);
}

export type WidgetTexts = {
  pageOf: (page: number, total: number) => string;
  page: (page: number) => string;
  /** The time still to listen, `ms` long. */
  left: (ms: number) => string;
  notStarted: string;
  empty: string;
};

/** What the widget reads: everything already worded, so it needs no rules of its own. */
export type WidgetSnapshot = {
  version: 1;
  /** Shown when `books` is empty. */
  empty: string;
  books: {
    id: string;
    title: string;
    authors: string;
    progress: string;
    /** From 0 to 1; null when the book's length is not known. */
    share: number | null;
    /** The cover's file name in the widget's folder, or null for none. */
    cover: string | null;
    /** The first letter of the title, drawn on a tile when there is no cover. */
    letter: string;
    /** The tile's colour as `#rrggbb`, the one the app's covers use. */
    tile: string;
    url: string;
  }[];
};

/** The line under a book's title: the page reached, or the time left. */
export function progressLine(book: WidgetBook, texts: WidgetTexts): string {
  if (book.page !== null) {
    return book.pageCount
      ? texts.pageOf(book.page, book.pageCount)
      : texts.page(book.page);
  }
  if (book.time !== null) {
    return book.duration
      ? texts.left(Math.max(0, book.duration - book.time))
      : clock(book.time);
  }
  return texts.notStarted;
}

/** Where a tap on the book goes: the reader or player when it opens a file, else its page. */
export function widgetUrl(book: WidgetBook): string {
  return book.open
    ? fileRouteUrl(book.open.route, {
        bookId: book.bookId,
        fileId: book.open.fileId,
      })
    : `hootshelf://reading/books/${encodeURIComponent(book.bookId)}`;
}

function titleLetter(title: string): string {
  const [first] = Array.from(title.trim());
  return first ? first.toLocaleUpperCase() : "";
}

export function widgetSnapshot(
  books: WidgetBook[],
  texts: WidgetTexts,
  cover: (book: WidgetBook) => string | null,
): WidgetSnapshot {
  return {
    version: 1,
    empty: texts.empty,
    books: books.map((book) => {
      const percent = reachedPercent(book, book);
      return {
        id: book.bookId,
        title: book.title,
        authors: book.authors.join(", "),
        progress: progressLine(book, texts),
        share: percent === null ? null : percent / 100,
        cover: cover(book),
        letter: titleLetter(book.title),
        tile:
          coverCloths[coverColorIndex(book.bookId, coverCloths.length)] ?? "",
        url: widgetUrl(book),
      };
    }),
  };
}
