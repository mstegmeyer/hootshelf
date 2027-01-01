// The person's bookmarks on the phone: read from the copy, and fetched from
// the server, which no pull does. queue.ts changes them.

import { pageAt, parseEpubPlace } from "@hootshelf/core";
import { asc, desc, eq, sql } from "drizzle-orm";
import { createApi } from "./api.ts";
import { coverUrls } from "./library.ts";
import { reapplyWaiting } from "./queue-send.ts";
import {
  book,
  type LocalDb,
  mark,
  marksHashKey,
  meta,
  sharedHashKey,
  sharedHighlight,
} from "./schema.ts";
import { reach, type Server, syncState, wipeCount } from "./sync.ts";
import { dataChanged } from "./version.ts";

export type Mark = typeof mark.$inferSelect;

export type SharedHighlight = typeof sharedHighlight.$inferSelect;

/**
 * Whether what is typed as a mark's note is worth saving. `opened` is what the
 * field held at first: left alone, it must not go over a newer note that came
 * from another device meanwhile.
 */
export const noteChanged = (
  mark: Pick<Mark, "note">,
  opened: string,
  typed: string,
) => typed.trim() !== opened.trim() && (typed.trim() || null) !== mark.note;

/** The person's marks in a book, oldest first, as the server lists them. */
export function listMarks(db: LocalDb, bookId: string): Mark[] {
  return db
    .select()
    .from(mark)
    .where(eq(mark.bookId, bookId))
    .orderBy(asc(mark.createdAt), asc(mark.id))
    .all();
}

export function getMark(db: LocalDb, id: string): Mark | undefined {
  return db.select().from(mark).where(eq(mark.id, id)).get();
}

/** The person's latest highlights of all books, each with its book. */
export function latestHighlights(db: LocalDb, limit: number) {
  return db
    .select({
      mark,
      id: book.id,
      title: book.title,
      authors: book.authors,
      coverPath: book.coverPath,
      coverTone: book.coverTone,
    })
    .from(mark)
    .innerJoin(book, eq(book.id, mark.bookId))
    .where(eq(mark.kind, "highlight"))
    .orderBy(desc(mark.createdAt), desc(mark.id))
    .limit(limit)
    .all()
    .map(({ mark, id, title, authors, coverPath, coverTone }) => ({
      mark,
      book: {
        id,
        title,
        authors,
        thumbnailUrl: coverUrls(id, coverPath, coverTone).thumbnailUrl,
      },
    }));
}

/** The page a bookmark is on, for an e-book or PDF; null when it is not known. */
export function markPage(
  { format, locator }: { format: string; locator: string },
  pageCount: number | null,
) {
  if (format === "pdf") return Number(locator) + 1;
  if (format !== "epub" || !pageCount) return null;
  const at = parseEpubPlace(locator)?.locations.totalProgression;
  return at === undefined ? null : pageAt(at, pageCount);
}

/** What others share in a book, by person, each in book order. */
export function listSharedHighlights(
  db: LocalDb,
  bookId: string,
): SharedHighlight[] {
  return db
    .select()
    .from(sharedHighlight)
    .where(eq(sharedHighlight.bookId, bookId))
    .orderBy(sql`rowid`)
    .all();
}

const storedHash = (db: LocalDb, key: string) =>
  db.select({ value: meta.value }).from(meta).where(eq(meta.key, key)).get()
    ?.value;

const storeHash = (db: LocalDb, key: string, value: string) =>
  db
    .insert(meta)
    .values({ key, value })
    .onConflictDoUpdate({ target: meta.key, set: { value } })
    .run();

/**
 * Brings the person's marks and what others share up to date. Changes still
 * waiting stay on top of what the server has. Asks for nothing a server does
 * not keep, and does nothing when it does not answer.
 */
export async function fetchMarks(db: LocalDb, server: Server) {
  const { marks, highlights } = syncState(db);
  if (!marks) return;
  const wipes = wipeCount(db);
  const known = storedHash(db, marksHashKey);
  const sharedKnown = storedHash(db, sharedHashKey);
  const answer = await reach(server, async (fetchLimited) => {
    const api = createApi(server.baseUrl, server.token, fetchLimited);
    const own = await api.marks.$get({
      query: {
        ...(known && { known }),
        ...(highlights && { highlights: "true" }),
      },
    });
    const others = highlights
      ? await api.marks.shared.$get({
          query: sharedKnown ? { known: sharedKnown } : {},
        })
      : undefined;
    return {
      own: own.ok ? await own.json() : undefined,
      shared: others?.ok ? await others.json() : undefined,
    };
  });
  if (!answer || wipeCount(db) !== wipes) return;
  const { own, shared } = answer;
  if (own?.items) {
    const { items, hash } = own;
    db.transaction((tx) => {
      tx.delete(mark).run();
      for (const item of items) tx.insert(mark).values(item).run();
      reapplyWaiting(tx, ["markPut", "markDelete"]);
      storeHash(tx, marksHashKey, hash);
    });
  }
  if (shared?.items) {
    const { items, hash } = shared;
    db.transaction((tx) => {
      tx.delete(sharedHighlight).run();
      for (const item of items) tx.insert(sharedHighlight).values(item).run();
      storeHash(tx, sharedHashKey, hash);
    });
  }
  if (own?.items || shared?.items) dataChanged();
}
