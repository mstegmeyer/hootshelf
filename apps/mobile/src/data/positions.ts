import { and, asc, count, eq, notInArray } from "drizzle-orm";
import { createApi } from "./api.ts";
import { createRunSlots, isTransient } from "./run-slot.ts";
import {
  bookFile,
  type LocalDb,
  meta,
  readingPosition,
  syncHash,
} from "./schema.ts";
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

export type PositionSyncOptions = {
  /** How many positions to ask for at once. */
  pageSize?: number;
  /** This device's clock, in milliseconds. */
  now?: () => number;
};

/**
 * Fetches what changed in the signed-in person's positions, keeps the newer
 * one per file, then sends what the server does not have. Runs never overlap:
 * a call while one is in progress gets one further run that starts when it
 * ends, since the running one may be past sending a save made just now; all
 * calls during the same run share that further run.
 */
export function syncPositions(
  db: LocalDb,
  server: Server,
  options: PositionSyncOptions = {},
): Promise<PositionSync> {
  return requestRun(db, { server, options });
}

const { request: requestRun } = createRunSlots<
  LocalDb,
  { server: Server; options: PositionSyncOptions },
  PositionSync
>({
  run: (db, { server, options }) => runOnce(db, server, options),
  wipes: wipeCount,
  stopped: "stopped",
});

/** The highest revision fetched, so that the next run asks only for later ones. */
const revisionKey = "positionRevision";
/** The start of the server that revision is from. */
const startKey = "positionStartId";

function storedValue(db: Pick<LocalDb, "select">, key: string) {
  return db
    .select({ value: meta.value })
    .from(meta)
    .where(eq(meta.key, key))
    .get()?.value;
}

function storeValue(db: Pick<LocalDb, "insert">, key: string, value: string) {
  db.insert(meta)
    .values({ key, value })
    .onConflictDoUpdate({ target: meta.key, set: { value } })
    .run();
}

/**
 * How far this device's clock is behind the server's (negative when ahead):
 * zero unless the server's now lies outside the time the request took, so
 * that the time on the way never counts as a difference.
 */
function clockOffset(serverTime: number, sentAt: number, answeredAt: number) {
  if (serverTime < sentAt) return serverTime - sentAt;
  if (serverTime > answeredAt) return serverTime - answeredAt;
  return 0;
}

/**
 * Forgets the fetched positions of files the copy no longer has: the server
 * dropped them with the file, and a list of changes does not show that.
 * Returns how many went.
 */
function forgetDroppedFiles(db: LocalDb) {
  const pulled = db
    .select({ tableName: syncHash.tableName })
    .from(syncHash)
    .where(eq(syncHash.tableName, "bookFile"))
    .get();
  if (!pulled) return 0;
  return db
    .delete(readingPosition)
    .where(
      and(
        eq(readingPosition.sent, true),
        notInArray(
          readingPosition.fileId,
          db.select({ id: bookFile.id }).from(bookFile),
        ),
      ),
    )
    .returning({ fileId: readingPosition.fileId })
    .all().length;
}

type Fetched = {
  fileId: string;
  locator: string;
  fraction: number;
  reachedAt: number;
  revision: number;
};

async function runOnce(
  db: LocalDb,
  server: Server,
  { pageSize = 100, now = Date.now }: PositionSyncOptions,
): Promise<PositionSync> {
  const wipesBefore = wipeCount(db);
  const wiped = () => wipeCount(db) !== wipesBefore;
  const apiOver = (fetchLimited: typeof fetch) =>
    createApi(server.baseUrl, server.token, fetchLimited);
  let changed = false;
  try {
    // A position forgotten because the copy does not have its file yet would
    // never come again with `since`: after forgetting, ask for them all.
    const forgotten = forgetDroppedFiles(db);
    if (forgotten > 0) changed = true;
    let since = forgotten > 0 ? 0 : Number(storedValue(db, revisionKey) ?? 0);
    const lastStart = storedValue(db, startKey);
    let startId: string | undefined;

    const fetched: Fetched[] = [];
    let offset: number | undefined;
    let cursor: string | undefined;
    let more = true;
    do {
      const sentAt = now();
      const page = await reach(server, async (fetchLimited) => {
        const res = await apiOver(fetchLimited).reading.positions.$get({
          query: { cursor, limit: String(pageSize), since: String(since) },
        });
        return {
          status: res.status as number,
          body: res.ok ? await res.json() : undefined,
        };
      });
      if (wiped() || !page) return "stopped";
      if (page.status === 404) return "unsupported";
      if (!page.body) return "stopped";
      // Servers up to 0.6 do not tell their start: the positions wait here
      // until the server is updated.
      if (!page.body.startId) return "unsupported";
      offset ??= clockOffset(page.body.serverTime, sentAt, now());
      // The first page's: a restart between two pages shows in the next run,
      // which then lists everything.
      startId ??= page.body.startId;
      if (startId !== lastStart && since > 0) {
        // On a restored backup, changes get revisions that `since` leaves out.
        since = 0;
        continue;
      }
      fetched.push(...page.body.items);
      cursor = page.body.nextCursor ?? undefined;
      more = cursor !== undefined;
    } while (more);
    // Saves made here are in this device's time; fetched and sent ones are
    // in the server's.
    const shift = offset;

    db.transaction((tx) => {
      const local = new Map(
        tx
          .select()
          .from(readingPosition)
          .all()
          .map((row) => [row.fileId, row]),
      );
      if (startId !== lastStart) {
        const listed = new Map(
          fetched.map((item) => [item.fileId, item.reachedAt]),
        );
        for (const { fileId, reachedAt, sent } of local.values()) {
          if (!sent || (listed.get(fileId) ?? -1) >= reachedAt) continue;
          // The backup lacks it; sending puts it in the server's time.
          tx.update(readingPosition)
            .set({ sent: false, reachedAt: reachedAt - shift })
            .where(eq(readingPosition.fileId, fileId))
            .run();
        }
      }
      for (const item of fetched) {
        const mine = local.get(item.fileId);
        if (mine) {
          const mineAt = mine.sent ? mine.reachedAt : mine.reachedAt + shift;
          if (item.reachedAt < mineAt) continue;
          const same =
            mine.sent &&
            mine.locator === item.locator &&
            mine.fraction === item.fraction &&
            mine.reachedAt === item.reachedAt;
          if (same) continue;
        }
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
      const revision = Math.max(since, ...fetched.map((item) => item.revision));
      storeValue(tx, revisionKey, String(revision));
      storeValue(tx, startKey, startId);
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
            reachedAt: Math.max(0, row.reachedAt + shift),
          },
        });
        if (res.ok) {
          return { status: 200, body: await res.json(), code: undefined };
        }
        const refusal = (await res.json().catch(() => null)) as {
          error?: { code?: string };
        } | null;
        return {
          status: res.status as number,
          body: undefined,
          code: refusal?.error?.code,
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
        changed = true;
      } else if (answer.status === 404 && answer.code === "not_found") {
        // The file is gone from the server, and the position with it.
        db.delete(readingPosition).where(stillThisSave).run();
        changed = true;
      }
      // Any other refusal keeps the position here, to open at and send again.
    }

    return "synced";
  } finally {
    if (changed) dataChanged();
  }
}
