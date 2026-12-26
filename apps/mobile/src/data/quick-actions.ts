import { and, asc, desc, eq } from "drizzle-orm";
import { opensHere } from "./downloads.ts";
import {
  book,
  bookFile,
  download,
  type LocalDb,
  reading,
  readingPosition,
} from "./schema.ts";

export type QuickActionTarget = {
  bookId: string;
  fileId: string;
  title: string;
};

export type QuickActionTargets = {
  listening: QuickActionTarget | null;
  reading: QuickActionTarget | null;
};

export type QuickActionLabels = {
  scan: string;
  continueListening: string;
  continueReading: string;
};

export type QuickActionItem = {
  id: "scan" | "continue-listening" | "continue-reading";
  title: string;
  subtitle?: string;
  url: string;
  iosSymbol: string;
  androidIcon: string;
};

const SCHEME = "hootshelf://";

/**
 * The audiobook last listened to and the e-book to continue among the files
 * kept on the device and the audiobooks `userId` is listening to now, which
 * stream. Copy-protected EPUBs are ignored. The e-book is the newest-read one
 * of the books `userId` is reading now (status "reading", as the widget's
 * rule); when there is none, the newest-read one.
 */
export function quickActionTargets(
  db: LocalDb,
  userId: string,
): QuickActionTargets {
  const beingRead = new Set(
    db
      .select({ bookId: reading.bookId })
      .from(reading)
      .where(and(eq(reading.userId, userId), eq(reading.status, "reading")))
      .all()
      .map((row) => row.bookId),
  );
  const rows = db
    .select({
      bookId: book.id,
      fileId: bookFile.id,
      title: book.title,
      format: bookFile.format,
      isProtected: bookFile.isProtected,
      how: download.how,
    })
    .from(readingPosition)
    .innerJoin(bookFile, eq(bookFile.id, readingPosition.fileId))
    .leftJoin(download, eq(download.fileId, bookFile.id))
    .innerJoin(book, eq(book.id, bookFile.bookId))
    .orderBy(desc(readingPosition.reachedAt), asc(bookFile.id))
    .all();

  let listening: QuickActionTarget | null = null;
  let readingNow: QuickActionTarget | null = null;
  let lastOpened: QuickActionTarget | null = null;
  for (const row of rows) {
    const onDevice = row.how !== null && row.how !== "declined";
    const streams = row.format === "audio" && beingRead.has(row.bookId);
    if (!onDevice && !streams) continue;
    if (row.format === "audio") {
      listening ??= {
        bookId: row.bookId,
        fileId: row.fileId,
        title: row.title,
      };
    } else if (opensHere(row)) {
      const target = {
        bookId: row.bookId,
        fileId: row.fileId,
        title: row.title,
      };
      if (beingRead.has(row.bookId)) readingNow ??= target;
      else lastOpened ??= target;
    }
    if (listening && readingNow) break;
  }
  return { listening, reading: readingNow ?? lastOpened };
}

export function fileRouteUrl(
  route: "player" | "read",
  target: Pick<QuickActionTarget, "bookId" | "fileId">,
) {
  const params = new URLSearchParams({
    bookId: target.bookId,
    fileId: target.fileId,
  });
  return `${SCHEME}${route}?${params.toString()}`;
}

/**
 * Builds the home-screen quick actions in display order. Passing `null` for
 * `targets` (when signed out) leaves only "Scan a book".
 */
export function buildQuickActions(
  targets: QuickActionTargets | null,
  labels: QuickActionLabels,
): QuickActionItem[] {
  const items: QuickActionItem[] = [
    {
      id: "scan",
      title: labels.scan,
      url: `${SCHEME}scan`,
      iosSymbol: "barcode.viewfinder",
      androidIcon: "ic_shortcut_scan",
    },
  ];
  if (targets?.listening) {
    items.push({
      id: "continue-listening",
      title: labels.continueListening,
      subtitle: targets.listening.title,
      url: fileRouteUrl("player", targets.listening),
      iosSymbol: "headphones",
      androidIcon: "ic_shortcut_listen",
    });
  }
  if (targets?.reading) {
    items.push({
      id: "continue-reading",
      title: labels.continueReading,
      subtitle: targets.reading.title,
      url: fileRouteUrl("read", targets.reading),
      iosSymbol: "book",
      androidIcon: "ic_shortcut_read",
    });
  }
  return items;
}

/** Turns a `hootshelf://` quick-action URL into an Expo Router href, or null when unrecognized. */
export function quickActionHref(url: string): string | null {
  if (!url.startsWith(SCHEME)) return null;
  const rest = url.slice(SCHEME.length);
  const queryAt = rest.indexOf("?");
  const route = queryAt === -1 ? rest : rest.slice(0, queryAt);
  const query = queryAt === -1 ? "" : rest.slice(queryAt + 1);
  if (route === "scan") return "/scan";
  if (route === "player" || route === "read") {
    const params = new URLSearchParams(query);
    const bookId = params.get("bookId");
    const fileId = params.get("fileId");
    if (!bookId || !fileId) return null;
    const clean = new URLSearchParams({ bookId, fileId });
    return `/${route}?${clean.toString()}`;
  }
  return null;
}

export function sameQuickActions(
  a: readonly QuickActionItem[],
  b: readonly QuickActionItem[],
): boolean {
  if (a.length !== b.length) return false;
  return a.every((item, index) => {
    const other = b[index];
    return (
      other !== undefined &&
      item.id === other.id &&
      item.title === other.title &&
      item.subtitle === other.subtitle &&
      item.url === other.url &&
      item.iosSymbol === other.iosSymbol &&
      item.androidIcon === other.androidIcon
    );
  });
}
