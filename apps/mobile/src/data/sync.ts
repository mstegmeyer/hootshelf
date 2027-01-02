// One run against the server: check that it speaks the app's sync format,
// send the queued changes in order, pull, and put the changes still waiting
// back on top of what the pull brought.

import { and, asc, eq, gt } from "drizzle-orm";
import { createApi } from "./api.ts";
import {
  applyPull,
  oldestSyncFormat,
  pullRequest,
  RefusedPull,
  sharedFormat,
  syncFormat,
} from "./pull.ts";
import { isUnconfirmedContact } from "./queue.ts";
import {
  reapplyKeepingOrder,
  reapplyWaiting,
  releaseAll,
  releaseChange,
  rowOf,
  settleChange,
  takeForSending,
} from "./queue-send.ts";
import { asChange, type QueuedChange } from "./queue-types.ts";
import { createRunSlots, isTransient } from "./run-slot.ts";
import { emptyLocalDb, type LocalDb, meta, queuedChange } from "./schema.ts";
import { dataChanged } from "./version.ts";

/** Where the server is and who is signed in, as `createApi` takes them. */
export type Server = {
  baseUrl: string;
  token: string;
  fetch?: typeof fetch;
  /** How long one request, answer included, may take; 30 seconds if absent. */
  timeoutMs?: number;
};

/** The server and the signed-in user for a sync run. */
export type SyncServer = Server & {
  /** Who is signed in; waiting changes of anyone else are dropped unsent. */
  userId: string;
  /**
   * Called at most once, when a run ends: the titles of the books that were
   * removed on the phone but stay in the library with what was added to them
   * since. A title is undefined when only the book's id is known.
   */
  onBooksStay?: (titles: (string | undefined)[]) => void;
};

const defaultTimeoutMs = 30_000;

export type SyncResult =
  /** Everything waiting was sent, refused or not, and the copy pulled. */
  | { status: "synced" }
  /**
   * The copy was pulled, but changes still wait behind one the server failed
   * on, now or recently; a later run sends them.
   */
  | { status: "held" }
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
  /** The server shares wishlists and keeps what is taken. */
  wishlistSharing: boolean;
  /** An admin lets people without an account open them by link. */
  wishlistLinks: boolean;
  /** The sync format of the server's library, which the pull asks for. */
  format: number;
  /** The server keeps bookmarks. */
  marks: boolean;
  /** Its bookmarks can be highlights, and be shared. */
  highlights: boolean;
  /** The server stores each person's settings for the audiobook player. */
  playerSettings: boolean;
  /** The server keeps transcripts of audiobooks. */
  transcripts: boolean;
  /** The server keeps the format of a read. */
  readFormat: boolean;
  /** A new password can revoke app passwords and API keys. */
  revokeKeys: boolean;
  /** The server searches covers by title for a book without ISBNs. */
  coversByTitle: boolean;
  /** Reading a finished book on keeps its rating and note on the server. */
  reopenKeepsReview: boolean;
  /** Its books to read have an order of their own. */
  wantOrder: boolean;
  /** The server says how a book differs from the catalogues. */
  compareDetails: boolean;
};

const stateKey = "sync";
const unknownState: SyncState = {
  offline: false,
  update: null,
  syncedAt: null,
  buyLink: false,
  wishlistSharing: false,
  wishlistLinks: false,
  format: oldestSyncFormat,
  marks: false,
  highlights: false,
  playerSettings: false,
  transcripts: false,
  readFormat: false,
  revokeKeys: false,
  coversByTitle: false,
  reopenKeepsReview: false,
  wantOrder: false,
  compareDetails: false,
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

const wipes = new WeakMap<LocalDb, number>();

type CachedInstance = {
  baseUrl: string;
  fetch: typeof fetch | undefined;
  checkedAt: number;
};

/** How long a compatible `/instance` check is reused in the same session. */
export const instanceCacheTtlMs = 15 * 60_000;
const instanceCache = new WeakMap<LocalDb, CachedInstance>();

/**
 * Sends the waiting changes and refreshes the copy. Runs never overlap. A
 * call while a run is in progress gets the result of one further run that
 * starts when that run ends, because the progressing run may be past sending
 * or pulling what the caller just changed; all calls during the same run
 * share that further run.
 */
const runs = createRunSlots<LocalDb, SyncServer, SyncResult>({
  run: (db, server) => runOnce(db, server),
  wipes: (db) => wipes.get(db) ?? 0,
  stopped: signedOut,
});

export const sync = runs.request;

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
  runs.reset(db);
  instanceCache.delete(db);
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

/**
 * How long a change waits after the server failed on it `failures` times in
 * a row: half a minute, doubling up to half an hour.
 */
export const holdBackMs = (failures: number) =>
  Math.min(30_000 * 2 ** (failures - 1), 30 * 60_000);

/** When a change the server failed on may be sent again; 0 if it never failed. */
export const heldUntil = (change: {
  failures: number;
  lastAttemptAt: number | null;
}) =>
  change.failures > 0
    ? (change.lastAttemptAt ?? 0) + holdBackMs(change.failures)
    : 0;

/** The API call that makes the change on the server. */
function send(
  db: LocalDb,
  api: ReturnType<typeof createApi>,
  change: QueuedChange,
) {
  switch (change.kind) {
    case "status": {
      const { bookId, ...json } = change.intent;
      return api.reading.books[":bookId"].$put({ param: { bookId }, json });
    }
    case "progress": {
      const { bookId, ...json } = change.intent;
      return api.reading.books[":bookId"].progress.$post({
        param: { bookId },
        json,
      });
    }
    case "finish": {
      const { bookId, ...json } = change.intent;
      return api.reading.books[":bookId"].finish.$post({
        param: { bookId },
        json,
      });
    }
    case "reopen": {
      const { bookId, ...json } = change.intent;
      return api.reading.books[":bookId"].reopen.$post({
        param: { bookId },
        json,
      });
    }
    case "review": {
      const { bookId, ...json } = change.intent;
      return api.reading.books[":bookId"].review.$put({
        param: { bookId },
        json,
      });
    }
    case "lend": {
      // Checked again when sending: a lend queued before the queue checked for
      // it may name a person by an id the server never saw.
      const { contact } = change.intent;
      const json =
        "id" in contact && isUnconfirmedContact(db, contact.id)
          ? { ...change.intent, contact: { name: change.refs.contactName } }
          : change.intent;
      return api.loans.lent.$post({ json });
    }
    case "return": {
      const { loanId, ...json } = change.intent;
      return api.loans[":id"].return.$post({ param: { id: loanId }, json });
    }
    case "editLoan": {
      // As for a lend: the person's id may still be one the server never saw.
      const { loanId, contact, ...rest } = change.intent;
      const person =
        contact && "id" in contact && isUnconfirmedContact(db, contact.id)
          ? { name: change.refs.contactName }
          : contact;
      return api.loans[":id"].$patch({
        param: { id: loanId },
        json: { ...rest, contact: person },
      });
    }
    case "pageCount": {
      const { bookId, ...json } = change.intent;
      return api.books[":id"].$patch({ param: { id: bookId }, json });
    }
    case "remove":
      return api.books.remove.$post({ json: change.intent });
    case "removeProgress": {
      const { bookId, id } = change.intent;
      return api.reading.books[":bookId"].progress[":id"].$delete({
        param: { bookId, id },
      });
    }
    case "markPut": {
      const { id, ...json } = change.intent;
      return api.marks[":id"].$put({ param: { id }, json });
    }
    case "markDelete":
      return api.marks[":id"].$delete({ param: change.intent });
    case "moveCopy": {
      const { bookId, copyId, ...json } = change.intent;
      return api.books[":id"].copies[":copyId"].$patch({
        param: { id: bookId, copyId },
        json,
      });
    }
    case "wantPlace": {
      const { bookId, ...json } = change.intent;
      return api.reading.books[":bookId"]["want-place"].$put({
        param: { bookId },
        json,
      });
    }
    case "goal": {
      const { year, books, pages } = change.intent;
      return books === null && pages === null
        ? api.statistics.goals[":year"].$delete({
            param: { year: String(year) },
          })
        : api.statistics.goals[":year"].$put({
            param: { year: String(year) },
            json: { books, pages },
          });
    }
  }
}

export type Answer = {
  ok: boolean;
  status: number;
  statusText: string;
  headers: { get(name: string): string | null };
  json(): Promise<unknown>;
};

/** The API's own error in an answer; undefined when something else answered. */
export async function apiErrorOf(res: Answer) {
  const body: unknown = await res.json().catch(() => undefined);
  const error =
    body && typeof body === "object" && "error" in body
      ? (body.error as { code?: unknown; message?: unknown })
      : undefined;
  return typeof error?.code === "string"
    ? { code: error.code, message: String(error.message ?? "") }
    : undefined;
}

const httpError = (res: Answer) => ({
  code: `http_${res.status}`,
  message: res.statusText,
});

const isJson = (res: Answer) =>
  res.headers.get("content-type")?.includes("application/json") === true;

/**
 * What the server's answer to a change means: accepted, refused for good
 * with its error, or an error that may pass. Only the API can accept or
 * refuse: a proxy, a login page or a Wi-Fi portal in front of it may answer
 * with any status, so an answer that is not the API's holds the change back.
 * A 403 is a refusal only as `demo_locked`. Removing an entry the server no
 * longer has is done, as the API's rules for sending a change again say.
 */
async function outcomeOf(res: Answer, change: QueuedChange) {
  if (res.ok) {
    return res.status === 204 || isJson(res)
      ? ({ accepted: true } as const)
      : ({ failure: httpError(res) } as const);
  }
  const error = await apiErrorOf(res);
  if (!error) return { failure: httpError(res) } as const;
  if (
    res.status === 404 &&
    error.code === "not_found" &&
    change.kind === "removeProgress"
  ) {
    return { accepted: true } as const;
  }
  const mayPass =
    isTransient(res.status) ||
    (res.status === 403 && error.code !== "demo_locked");
  return mayPass
    ? ({ failure: error } as const)
    : ({ refusal: error } as const);
}

/**
 * The titles of the books a removal left in the library, by the server's
 * answer.
 */
async function titlesStaying(res: Answer, change: QueuedChange) {
  if (change.kind !== "remove" || !res.ok) return [];
  const { refs } = change;
  const body = (await res.json().catch(() => undefined)) as
    | { inLibrary: string[] }
    | undefined;
  return (body?.inLibrary ?? []).map((id) =>
    id === refs.bookId ? refs.title : undefined,
  );
}

async function runOnce(db: LocalDb, server: SyncServer): Promise<SyncResult> {
  const wipesBefore = wipes.get(db) ?? 0;
  const wiped = () => (wipes.get(db) ?? 0) !== wipesBefore;
  // Subscribers hear once, after the run, instead of after every change
  // it settles and every table it pulls.
  let changed = false;
  const staying: (string | undefined)[] = [];
  try {
    return await sendAndPull(db, server, wiped, staying, () => {
      changed = true;
    });
  } finally {
    if (changed && !wiped()) dataChanged();
    if (staying.length > 0 && !wiped()) server.onBooksStay?.(staying);
  }
}

async function checkInstance(
  db: LocalDb,
  server: Server,
  wiped: () => boolean,
): Promise<SyncResult | null> {
  const checked = await reach(server, async (fetchLimited) => {
    const res = await createApi(
      server.baseUrl,
      server.token,
      fetchLimited,
    ).instance.$get();
    const info = res.ok ? await res.json().catch(() => undefined) : undefined;
    return { res, info };
  });
  if (wiped()) return signedOut;
  if (!checked) return unreachable(db);
  remember(db, { offline: false });
  if (!checked.res.ok) {
    instanceCache.delete(db);
    return failed(checked.res);
  }
  const { info } = checked;
  // Servers from before the phone app do not list sync formats at all.
  const formats: unknown = info?.syncFormats;
  const format = Array.isArray(formats) ? sharedFormat(formats) : undefined;
  if (!info || format === undefined) {
    instanceCache.delete(db);
    const newer = Array.isArray(formats) && formats.some((f) => f > syncFormat);
    const update = newer ? "app" : "server";
    remember(db, { update });
    return { status: "unsupported", update };
  }
  remember(db, {
    update: null,
    format,
    buyLink: info.capabilities.buyLink,
    wishlistSharing: info.capabilities.wishlistSharing === true,
    // A server with sharing but without the switch has them on.
    wishlistLinks: info.capabilities.wishlistLinks !== false,
    marks: info.capabilities.marks ?? false,
    highlights: info.capabilities.highlights ?? false,
    playerSettings: info.capabilities.playerSettings ?? false,
    transcripts: info.capabilities.transcripts ?? false,
    readFormat: info.capabilities.readFormat ?? false,
    revokeKeys: info.capabilities.revokeKeys ?? false,
    coversByTitle: info.capabilities.coversByTitle ?? false,
    reopenKeepsReview: info.capabilities.reopenKeepsReview ?? false,
    wantOrder: info.capabilities.wantOrder ?? false,
    compareDetails: info.capabilities.compareDetails ?? false,
  });
  instanceCache.set(db, {
    baseUrl: server.baseUrl,
    fetch: server.fetch,
    checkedAt: Date.now(),
  });
  return null;
}

function hasFreshInstanceCheck(db: LocalDb, server: Server) {
  const cached = instanceCache.get(db);
  return (
    cached !== undefined &&
    cached.baseUrl === server.baseUrl &&
    cached.fetch === server.fetch &&
    Date.now() - cached.checkedAt < instanceCacheTtlMs
  );
}

async function sendAndPull(
  db: LocalDb,
  server: SyncServer,
  wiped: () => boolean,
  staying: (string | undefined)[],
  changed: () => void,
): Promise<SyncResult> {
  const apiOver = (fetchLimited: typeof fetch) =>
    createApi(server.baseUrl, server.token, fetchLimited);
  // Runs never overlap, so nothing is being sent when one starts.
  releaseAll(db);

  if (!hasFreshInstanceCheck(db, server)) {
    const problem = await checkInstance(db, server, wiped);
    if (problem) return problem;
  }

  // Changes are sent in order: one the server failed on holds back the ones
  // after it, which may build on it, but not the pull.
  let held = false;
  let after = 0;
  // Highlights, which a server from before them would keep as bookmarks, with
  // what builds on them, and moves of wanted books, which one from before them
  // would answer with 404. They wait for a server that knows them.
  const unsendable = new Set<number>();
  for (;;) {
    const row = db
      .select()
      .from(queuedChange)
      .where(
        and(eq(queuedChange.state, "waiting"), gt(queuedChange.seq, after)),
      )
      .orderBy(asc(queuedChange.seq))
      .limit(1)
      .get();
    if (!row) break;
    const change = asChange(row);
    after = change.seq;
    if (change.userId !== server.userId) {
      settleChange(db, change.seq);
      changed();
      continue;
    }
    const unknownHere =
      (change.kind === "markPut" &&
        change.intent.kind === "highlight" &&
        !syncState(db).highlights) ||
      (change.kind === "wantPlace" && !syncState(db).wantOrder);
    if (
      unknownHere ||
      (change.dependsOn !== null && unsendable.has(change.dependsOn))
    ) {
      unsendable.add(change.seq);
      continue;
    }
    const now = Date.now();
    if (now < heldUntil(change)) {
      held = true;
      break;
    }
    // A change once tried can no longer be taken back, and an undo is offered
    // for a lend: ask first whether the server is there, whatever is cached.
    if (change.kind === "lend") {
      const problem = await checkInstance(db, server, wiped);
      if (problem) return problem;
      // Undone while the server was asked. The next change then gets the same
      // number, so the number alone does not say it is still this one.
      const queued = rowOf(db, change.seq);
      if (queued?.kind !== "lend" || queued.intent.id !== change.intent.id) {
        after = change.seq - 1;
        continue;
      }
    }
    takeForSending(db, change, now);
    const sent = await reach(server, async (fetchLimited) => {
      const res = await send(db, apiOver(fetchLimited), change);
      return {
        status: res.status as number,
        outcome: await outcomeOf(res, change),
        titles: await titlesStaying(res, change),
      };
    });
    if (wiped()) return signedOut;
    if (!sent) {
      releaseChange(db, change.seq);
      return unreachable(db);
    }
    const { status, outcome, titles } = sent;
    if (status === 401) {
      releaseChange(db, change.seq);
      return signedOut;
    }
    changed();
    if ("failure" in outcome) {
      releaseChange(db, change.seq, outcome.failure);
      held = true;
      break;
    }
    settleChange(
      db,
      change.seq,
      "refusal" in outcome ? outcome.refusal : undefined,
    );
    staying.push(...titles);
  }

  const request = pullRequest(db, syncState(db).format);
  const answer = await reach(server, async (fetchLimited) => {
    const res = await apiOver(fetchLimited).sync.pull.$post({ json: request });
    const body = res.ok ? await res.json().catch(() => undefined) : undefined;
    const error = !res.ok ? await apiErrorOf(res) : undefined;
    return { res, body, error };
  });
  if (wiped()) return signedOut;
  if (!answer) return unreachable(db);
  const { res: pulled, body: response, error: pullError } = answer;
  remember(db, { offline: false });
  if (!pulled.ok) {
    if (pullError?.code === "sync_format_unsupported") {
      instanceCache.delete(db);
      const rechecked = await checkInstance(db, server, wiped);
      if (rechecked) return rechecked;
    }
    return failed(pulled);
  }
  if (!response) return { status: "server-error", httpStatus: pulled.status };
  try {
    const replaced = db.transaction((tx) => {
      const names = applyPull(tx, response);
      if (names.includes("reading")) reapplyWaiting(tx);
      else if (names.length > 0) reapplyKeepingOrder(tx);
      remember(tx, { offline: false, syncedAt: Date.now() });
      return names;
    });
    if (replaced.length > 0) changed();
  } catch (error) {
    if (!(error instanceof RefusedPull)) throw error;
    return { status: "server-error", httpStatus: pulled.status };
  }
  return held ? { status: "held" } : { status: "synced" };
}
