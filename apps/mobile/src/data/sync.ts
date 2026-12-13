// One run against the server: check that it speaks the app's sync format,
// send the queued changes in order, pull, and put the changes still waiting
// back on top of what the pull brought.

import { and, asc, eq, gt, inArray } from "drizzle-orm";
import { createApi } from "./api.ts";
import { applyPull, pullRequest, syncFormat } from "./pull.ts";
import { droppedWhenRefused, reapplyWaiting } from "./queue.ts";
import {
  emptyLocalDb,
  type LocalDb,
  meta,
  queuedChange,
  syncHash,
} from "./schema.ts";
import { dataChanged } from "./version.ts";

/** Where the server is and who is signed in, as `createApi` takes them. */
export type Server = {
  baseUrl: string;
  token: string;
  fetch?: typeof fetch;
  /** How long one request, answer included, may take; 30 seconds if absent. */
  timeoutMs?: number;
};

const defaultTimeoutMs = 30_000;

export type SyncResult =
  /** Everything waiting was sent, refused or not, and the copy pulled. */
  | { status: "synced" }
  /** The server could not be reached. */
  | { status: "offline" }
  | { status: "signed-out" }
  /** The server answered 408, 429, 5xx or something the app cannot read. */
  | { status: "server-error"; httpStatus: number }
  /** Nothing was sent or pulled; `update` names the side that is too old. */
  | { status: "unsupported"; update: "app" | "server" };

const signedOut: SyncResult = { status: "signed-out" };
const offline: SyncResult = { status: "offline" };

/**
 * What the runs found out about the server. It is kept with the copy, so it
 * outlives a relaunch and goes when the copy is emptied.
 */
export type SyncState = {
  /** The last run could not reach the server. */
  offline: boolean;
  /** The side to update, as the server's last answer about formats said. */
  update: "app" | "server" | null;
  /** When a run last brought the copy up to date, in milliseconds. */
  syncedAt: number | null;
  /** The server offers the buy link on wishlist books. */
  buyLink: boolean;
};

const stateKey = "sync";
const unknownState: SyncState = {
  offline: false,
  update: null,
  syncedAt: null,
  buyLink: false,
};

export function syncState(db: LocalDb): SyncState {
  const stored = db
    .select({ value: meta.value })
    .from(meta)
    .where(eq(meta.key, stateKey))
    .get();
  return stored
    ? { ...unknownState, ...(JSON.parse(stored.value) as Partial<SyncState>) }
    : unknownState;
}

function remember(db: LocalDb, found: Partial<SyncState>) {
  const value = JSON.stringify({ ...syncState(db), ...found });
  db.insert(meta)
    .values({ key: stateKey, value })
    .onConflictDoUpdate({ target: meta.key, set: { value } })
    .run();
}

function unreachable(db: LocalDb): SyncResult {
  remember(db, { offline: true });
  return offline;
}

type Slot = {
  current: Promise<SyncResult>;
  /** The one further run that every call during `current` shares. */
  next?: Promise<SyncResult>;
};

const slots = new WeakMap<LocalDb, Slot>();
const wipes = new WeakMap<LocalDb, number>();

function startRun(db: LocalDb, server: Server): Slot {
  const slot: Slot = { current: runOnce(db, server) };
  slots.set(db, slot);
  // The slot stays while a further run is queued, so that a call between the
  // two runs joins it instead of starting a run that overlaps it.
  const settle = () => {
    if (slots.get(db) === slot && !slot.next) slots.delete(db);
  };
  slot.current.then(settle, settle);
  return slot;
}

/**
 * Sends the waiting changes and refreshes the copy. Runs never overlap. A
 * call while a run is in progress gets the result of one further run that
 * starts when that run ends, because the progressing run may be past sending
 * or pulling what the caller just changed; all calls during the same run
 * share that further run.
 */
export function sync(db: LocalDb, server: Server): Promise<SyncResult> {
  const slot = slots.get(db);
  if (!slot) return startRun(db, server).current;
  if (slot.next) return slot.next;
  const wipesWhenAsked = wipes.get(db) ?? 0;
  slot.next = slot.current
    .then(
      () => undefined,
      () => undefined,
    )
    .then(() =>
      // The copy and the session this run was asked for are gone.
      (wipes.get(db) ?? 0) !== wipesWhenAsked
        ? signedOut
        : startRun(db, server).current,
    );
  return slot.next;
}

/** How often the copy was wiped, for work that must stop when the person signs out. */
export function wipeCount(db: LocalDb) {
  return wipes.get(db) ?? 0;
}

/**
 * Empties the queue and the copy, for signing out. A run in progress stops
 * at its next answer without writing anything.
 */
export function wipe(db: LocalDb) {
  wipes.set(db, (wipes.get(db) ?? 0) + 1);
  slots.delete(db);
  emptyLocalDb(db);
  dataChanged();
}

/**
 * What `request` found out, or undefined when it got no answer in time. The
 * request gets a `fetch` that is aborted when the limit passes, and a server
 * that never answers is treated like one that cannot be reached. Reading the
 * answer's body belongs inside `request`, so that it is limited too.
 */
export async function reach<Res>(
  server: Server,
  request: (fetchLimited: typeof fetch) => Promise<Res>,
) {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const expired = new Promise<undefined>((resolve) => {
    timer = setTimeout(() => {
      controller.abort();
      resolve(undefined);
    }, server.timeoutMs ?? defaultTimeoutMs);
  });
  const fetchLimited: typeof fetch = (input, init) =>
    (server.fetch ?? fetch)(input, { ...init, signal: controller.signal });
  try {
    const answer = await Promise.race([request(fetchLimited), expired]);
    return controller.signal.aborted ? undefined : answer;
  } catch {
    return undefined;
  } finally {
    clearTimeout(timer);
  }
}

const failed = (res: { status: number }): SyncResult =>
  res.status === 401
    ? signedOut
    : { status: "server-error", httpStatus: res.status };

/** Whether the change may succeed when sent again later. */
const isTransient = (status: number) =>
  status === 401 || status === 408 || status === 429 || status >= 500;

type Queued = typeof queuedChange.$inferSelect;

const send = (fetchLimited: typeof fetch, server: Server, change: Queued) =>
  fetchLimited(`${server.baseUrl}/api/v1${change.path}`, {
    method: change.method,
    headers: {
      Authorization: `Bearer ${server.token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(change.body),
    credentials: "omit",
  });

async function errorOf(res: Response) {
  const body: unknown = await res.json().catch(() => undefined);
  const error =
    body && typeof body === "object" && "error" in body
      ? (body.error as { code?: unknown; message?: unknown })
      : undefined;
  if (typeof error?.code !== "string") {
    return { code: `http_${res.status}`, message: res.statusText };
  }
  const message = String(error.message ?? "");
  // The server gives a time past the book's length the general code.
  return {
    code:
      error.code === "bad_request" && message === "The book is shorter"
        ? "beyond_end"
        : error.code,
    message,
  };
}

/**
 * Takes a change out of the waiting ones: gone when sent, kept with the
 * server's error when refused (an automatic progress entry is dropped
 * instead: the person never made it by hand). Either way the next pull brings the tables it
 * touched as the server has them, whatever the server made of it.
 */
function settle(
  db: LocalDb,
  change: Queued,
  error?: { code: string; message: string },
) {
  db.transaction((tx) => {
    tx.delete(syncHash).where(inArray(syncHash.tableName, change.tables)).run();
    const row = eq(queuedChange.seq, change.seq);
    if (error) {
      tx.update(queuedChange)
        .set({
          state: "refused",
          errorCode: error.code,
          errorMessage: error.message,
        })
        .where(row)
        .run();
    } else {
      tx.delete(queuedChange).where(row).run();
    }
  });
  dataChanged();
}

async function runOnce(db: LocalDb, server: Server): Promise<SyncResult> {
  const wipesBefore = wipes.get(db) ?? 0;
  const wiped = () => (wipes.get(db) ?? 0) !== wipesBefore;
  const apiOver = (fetchLimited: typeof fetch) =>
    createApi(server.baseUrl, server.token, fetchLimited);

  const checked = await reach(server, async (fetchLimited) => {
    const res = await apiOver(fetchLimited).instance.$get();
    const info = res.ok ? await res.json().catch(() => undefined) : undefined;
    return { res, info };
  });
  if (wiped()) return signedOut;
  if (!checked) return unreachable(db);
  remember(db, { offline: false });
  if (!checked.res.ok) return failed(checked.res);
  const { info } = checked;
  // Servers from before the phone app do not list sync formats at all.
  const formats: unknown = info?.syncFormats;
  if (!Array.isArray(formats) || !formats.includes(syncFormat)) {
    const newer = Array.isArray(formats) && formats.some((f) => f > syncFormat);
    const update = newer ? "app" : "server";
    remember(db, { update });
    return { status: "unsupported", update };
  }
  // Servers from before the buy link do not report it.
  remember(db, { update: null, buyLink: info?.buyLink === true });

  let after = 0;
  for (;;) {
    const change = db
      .select()
      .from(queuedChange)
      .where(
        and(eq(queuedChange.state, "waiting"), gt(queuedChange.seq, after)),
      )
      .orderBy(asc(queuedChange.seq))
      .limit(1)
      .get();
    if (!change) break;
    after = change.seq;
    db.update(queuedChange)
      .set({ attempts: change.attempts + 1, lastAttemptAt: Date.now() })
      .where(eq(queuedChange.seq, change.seq))
      .run();
    const sent = await reach(server, async (fetchLimited) => {
      const res = await send(fetchLimited, server, change);
      const refusal =
        !res.ok && !isTransient(res.status) && res.status >= 400
          ? await errorOf(res)
          : undefined;
      return { res, refusal };
    });
    if (wiped()) return signedOut;
    if (!sent) return unreachable(db);
    const { res, refusal } = sent;
    if (res.ok) {
      settle(db, change);
      continue;
    }
    if (!refusal) return failed(res);
    settle(db, change, droppedWhenRefused(change) ? undefined : refusal);
  }

  const request = pullRequest(db);
  const answer = await reach(server, async (fetchLimited) => {
    const res = await apiOver(fetchLimited).sync.pull.$post({ json: request });
    const body = res.ok ? await res.json().catch(() => undefined) : undefined;
    return { res, body };
  });
  if (wiped()) return signedOut;
  if (!answer) return unreachable(db);
  const { res: pulled, body: response } = answer;
  if (!pulled.ok) return failed(pulled);
  if (!response) return { status: "server-error", httpStatus: pulled.status };
  const replaced = db.transaction((tx) => {
    const names = applyPull(tx, response);
    if (names.length > 0) reapplyWaiting(tx);
    remember(tx, { syncedAt: Date.now() });
    return names;
  });
  // applyPull told subscribers before the waiting changes were back on top.
  if (replaced.length > 0) dataChanged();
  return { status: "synced" };
}
