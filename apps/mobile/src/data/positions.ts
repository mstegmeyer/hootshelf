import { and, asc, count, eq, notInArray } from "drizzle-orm";
import { createApi } from "./api.ts";
import { type LocalDb, readingPosition } from "./schema.ts";
import { reach, type Server, wipeCount } from "./sync.ts";
import { dataChanged } from "./version.ts";

export type Position = { locator: string; fraction: number; reachedAt: number };

/** Saves where the reader is in a file, for the next exchange. Tells no subscribers: it runs on every page turn. */
export function savePosition(
  db: LocalDb,
  fileId: string,
  place: { locator: string; fraction: number },
  now = Date.now(),
) {
  const row = {
    locator: place.locator,
    fraction: Math.min(1, Math.max(0, place.fraction)),
    reachedAt: now,
    sent: false,
  };
  db.insert(readingPosition)
    .values({ fileId, ...row })
    .onConflictDoUpdate({ target: readingPosition.fileId, set: row })
    .run();
}

/** Where to open a file: the newer of the position saved here and the one fetched last; null when there is none. */
export function positionToOpen(db: LocalDb, fileId: string): Position | null {
  const row = db
    .select({
      locator: readingPosition.locator,
      fraction: readingPosition.fraction,
      reachedAt: readingPosition.reachedAt,
    })
    .from(readingPosition)
    .where(eq(readingPosition.fileId, fileId))
    .get();
  return row ?? null;
}

/** How many positions saved here the server does not have yet. */
export function unsentPositionCount(db: LocalDb): number {
  return (
    db
      .select({ n: count() })
      .from(readingPosition)
      .where(eq(readingPosition.sent, false))
      .get()?.n ?? 0
  );
}

export type PositionSync = "synced" | "unsupported" | "stopped";

const running = new WeakMap<LocalDb, Promise<PositionSync>>();

/** Fetches the signed-in person's positions, keeps the newer one per file, then sends what the server does not have. */
export function syncPositions(
  db: LocalDb,
  server: Server,
  pageSize = 100,
): Promise<PositionSync> {
  const current = running.get(db);
  if (current) return current;
  const run = runOnce(db, server, pageSize).finally(() => {
    if (running.get(db) === run) running.delete(db);
  });
  running.set(db, run);
  return run;
}

/** Whether the server may accept the position when sent again later. */
const isTransient = (status: number) =>
  status === 401 || status === 408 || status === 429 || status >= 500;

type Stored = { locator: string; fraction: number; reachedAt: number };

async function runOnce(
  db: LocalDb,
  server: Server,
  pageSize: number,
): Promise<PositionSync> {
  const wipesBefore = wipeCount(db);
  const wiped = () => wipeCount(db) !== wipesBefore;
  const apiOver = (fetchLimited: typeof fetch) =>
    createApi(server.baseUrl, server.token, fetchLimited);
  let changed = false;
  try {
    const fetched: (Stored & { fileId: string })[] = [];
    let cursor: string | undefined;
    let pages = 0;
    do {
      pages++;
      const page = await reach(server, async (fetchLimited) => {
        const res = await apiOver(fetchLimited).reading.positions.$get({
          query: { cursor, limit: String(pageSize) },
        });
        return {
          status: res.status as number,
          body: res.ok ? await res.json() : undefined,
        };
      });
      if (wiped() || !page) return "stopped";
      if (page.status === 404) return "unsupported";
      if (!page.body) return "stopped";
      fetched.push(...page.body.items);
      cursor = page.body.nextCursor ?? undefined;
    } while (cursor);

    db.transaction((tx) => {
      const local = new Map(
        tx
          .select()
          .from(readingPosition)
          .all()
          .map((row) => [row.fileId, row]),
      );
      for (const item of fetched) {
        const mine = local.get(item.fileId);
        if (mine && item.reachedAt < mine.reachedAt) continue;
        const row = {
          locator: item.locator,
          fraction: item.fraction,
          reachedAt: item.reachedAt,
          sent: true,
        };
        tx.insert(readingPosition)
          .values({ fileId: item.fileId, ...row })
          .onConflictDoUpdate({ target: readingPosition.fileId, set: row })
          .run();
        changed = true;
      }
      // With several pages, a position changed meanwhile may have moved past the
      // cursor and be missing from the list.
      if (pages > 1) return;
      const dropped = tx
        .delete(readingPosition)
        .where(
          and(
            eq(readingPosition.sent, true),
            notInArray(
              readingPosition.fileId,
              fetched.map((item) => item.fileId),
            ),
          ),
        )
        .returning()
        .all();
      if (dropped.length > 0) changed = true;
    });

    const unsent = db
      .select()
      .from(readingPosition)
      .where(eq(readingPosition.sent, false))
      .orderBy(asc(readingPosition.reachedAt))
      .all();
    for (const row of unsent) {
      const answer = await reach(server, async (fetchLimited) => {
        const res = await apiOver(fetchLimited).reading.positions[
          ":fileId"
        ].$put({
          param: { fileId: row.fileId },
          json: {
            locator: row.locator,
            fraction: row.fraction,
            reachedAt: row.reachedAt,
          },
        });
        return {
          status: res.status as number,
          body: res.ok ? await res.json() : undefined,
        };
      });
      if (wiped() || !answer || isTransient(answer.status)) return "stopped";
      // A newer save may have come while this one was on its way.
      const stillThisSave = and(
        eq(readingPosition.fileId, row.fileId),
        eq(readingPosition.reachedAt, row.reachedAt),
        eq(readingPosition.locator, row.locator),
      );
      if (answer.body) {
        db.update(readingPosition)
          .set({
            locator: answer.body.locator,
            fraction: answer.body.fraction,
            reachedAt: answer.body.reachedAt,
            sent: true,
          })
          .where(stillThisSave)
          .run();
      } else {
        db.delete(readingPosition).where(stillThisSave).run();
      }
      changed = true;
    }

    return "synced";
  } finally {
    if (changed) dataChanged();
  }
}
