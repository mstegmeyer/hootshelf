// The person's bookmarks on the phone: read from the copy, and fetched from
// the server, which no pull does. queue.ts changes them.

import { pageAt, parseEpubPlace } from "@hootshelf/core";
import { asc, eq } from "drizzle-orm";
import { createApi } from "./api.ts";
import { reapplyWaiting } from "./queue-send.ts";
import { type LocalDb, mark, marksHashKey, meta } from "./schema.ts";
import { reach, type Server, syncState, wipeCount } from "./sync.ts";
import { dataChanged } from "./version.ts";

export type Mark = typeof mark.$inferSelect;

/** The bookmarks in a book, oldest first, as `GET /books/{bookId}/marks`. */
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

/**
 * Brings the bookmarks up to date. Changes still waiting stay on top of what
 * the server has. Does nothing with a server that keeps no bookmarks, or does
 * not answer.
 */
export async function fetchMarks(db: LocalDb, server: Server) {
  if (!syncState(db).marks) return;
  const wipes = wipeCount(db);
  const known = db
    .select({ value: meta.value })
    .from(meta)
    .where(eq(meta.key, marksHashKey))
    .get()?.value;
  const answer = await reach(server, async (fetchLimited) => {
    const res = await createApi(
      server.baseUrl,
      server.token,
      fetchLimited,
    ).marks.$get({ query: known ? { known } : {} });
    return res.ok ? await res.json() : undefined;
  });
  if (!answer?.items || wipeCount(db) !== wipes) return;
  const { items, hash } = answer;
  db.transaction((tx) => {
    tx.delete(mark).run();
    for (const item of items) tx.insert(mark).values(item).run();
    reapplyWaiting(tx, ["markPut", "markDelete"]);
    tx.insert(meta)
      .values({ key: marksHashKey, value: hash })
      .onConflictDoUpdate({ target: meta.key, set: { value: hash } })
      .run();
  });
  dataChanged();
}
