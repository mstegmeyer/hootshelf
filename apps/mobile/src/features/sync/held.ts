import { actionTimes, createHeldStore } from "@hootshelf/core";
import { notifyManager } from "@tanstack/react-query";
import { useSyncExternalStore } from "react";
import { useTranslation } from "react-i18next";
import { AppState } from "react-native";
import { LocalRefusal } from "../../data/queue.ts";
import { errorCode, Unreachable, useErrorMessage } from "../server/call.ts";
import {
  getSession,
  onSessionChange,
  onSessionReset,
} from "../session/session.ts";
import { clock } from "../shell/clock.ts";
import { feel } from "../shell/feel.ts";
import { isScreenReaderOn } from "../shell/screen-reader.ts";
import { showSnackbar } from "../shell/snackbar.tsx";
import { whenActive } from "../shell/while-active.ts";

export type HeldKind =
  | "loan"
  | "contact"
  | "copy"
  | "book"
  | "file"
  | "status"
  | "entry"
  | "genre"
  | "series"
  | "place"
  | "transcript"
  | "wishlistLink"
  /** A book scanned offline. */
  | "scan"
  /** A file kept on this phone; the server's own is `file`. */
  | "download";

export type HeldKey = `${HeldKind}:${string}`;

export type HoldOptions = {
  /** The things that go, all of which an undo brings back. */
  keys: HeldKey[];
  /** What a refusal calls them, such as "Dune" or "3 books". */
  name: string;
  /**
   * Calls the server, or makes a change with `queueChange`; `saveChange` would
   * return a refusal instead of throwing it.
   */
  send(): Promise<unknown>;
  /**
   * Fetches what the server has after a call to it, and the things stay away
   * until it resolves. It also runs after a refusal and after an answer that
   * came too late, so it must never say itself that something is deleted.
   * `refreshCopy` for lists of the phone's copy. For those of React Query
   * `invalidateQueries`, which resolves when it fails too: there `send` takes
   * the thing out of the query's data once the server has answered. `null` for
   * a change in the queue, which the copy has at once.
   */
  refresh: (() => Promise<unknown>) | null;
  /**
   * After "Undo", to bring back as well what was held of the things meanwhile.
   * `drop` does not call it.
   */
  undone?(): void;
  /** Said at the bottom with "Undo", for things without a `HeldRow`. */
  message?: string;
  /** Why it was refused, where `useErrorMessage` has no words of its own. */
  errorMessage?(error: Error): string;
};

/**
 * What has become of a thing: `held` while it can be taken back, `gone` once
 * it is deleted and only the lists do not know yet.
 */
export type HeldPhase = "none" | "held" | "sending" | "gone";

type Words = {
  undoLabel: string;
  errorMessage(error: Error): string;
  notDeleted(name: string, reason: string): string;
  notDeletedBoth(first: string, second: string, reason: string): string;
  /** From three on. */
  notDeletedMany(number: number, reason: string): string;
};

type Refusal = { name: string; reason: string };

/** In which a `HeldRow` closes, before its list is refreshed and loses it. */
export const closingMs = 520;
/** Not endless, because signing out waits for the answers. */
const answerWaitMs = 10_000;

const store = createHeldStore(clock);
const listeners = new Set<() => void>();
const endsAt = new Map<string, number>();
const heights = new Map<string, number>();
const undoneOf = new Map<string, HoldOptions["undone"]>();
const deleted = new Set<string>();
const underWay = new Set<Promise<void>>();
/** What was refused and has not been said yet. */
let refusals: Refusal[] = [];

store.subscribe(() => {
  for (const key of heights.keys()) {
    if (!store.keys().has(key)) heights.delete(key);
  }
});

const changed = () => {
  for (const listener of listeners) listener();
};
store.subscribe(changed);

/** What somebody else has deleted meanwhile is gone, as was wished. */
const isGone = (error: unknown) =>
  (error instanceof LocalRefusal ? error.code : errorCode(error as Error)) ===
  "not_found";

/**
 * Until the pages of React Query were told about new data, which happens a
 * moment after it is there: a thing let go before that would come back for that
 * moment.
 */
const pagesUpdated = () =>
  new Promise<void>((resolve) => notifyManager.schedule(resolve));

async function request(send: () => Promise<unknown>, answeredLate: () => void) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const answer = send();
    const late = new Promise<never>((_, reject) => {
      timer = setTimeout(() => {
        reject(new Unreachable());
        answer.then(answeredLate, answeredLate);
      }, answerWaitMs);
    });
    await Promise.race([answer, late]);
  } catch (error) {
    if (!isGone(error)) throw error;
  } finally {
    clearTimeout(timer);
  }
}

function refusalMessage(all: Refusal[], words: Words) {
  const reasons = [...new Set(all.map(({ reason }) => reason))];
  if (all.length > 2) {
    return words.notDeletedMany(all.length, reasons.join(" "));
  }
  const [first, second] = all;
  if (first && second && reasons.length === 1) {
    return words.notDeletedBoth(first.name, second.name, first.reason);
  }
  return all
    .map(({ name, reason }) => words.notDeleted(name, reason))
    .join(" ");
}

/**
 * What is sent on leaving the app fails while nobody is there to feel it, and
 * a message takes the place of the one before: so one tells all of it, also
 * what fails at the very moment of coming back.
 */
function tellRefusal(refusal: Refusal, words: Words) {
  refusals.push(refusal);
  if (refusals.length > 1) return;
  whenActive(() =>
    setTimeout(() => {
      const message = refusalMessage(refusals, words);
      refusals = [];
      feel("failed");
      showSnackbar({ message, tone: "error" });
    }, 0),
  );
}

function undo(...keys: HeldKey[]) {
  const back = keys.filter((key) => store.undo(key));
  if (back.length === 0) return;
  for (const key of back) undoneOf.get(key)?.();
  feel("press");
}

function hold(
  { keys, name, send, refresh, undone, message, errorMessage }: HoldOptions,
  words: Words,
) {
  const waitMs = isScreenReaderOn()
    ? actionTimes.heldWithScreenReader
    : actionTimes.held;
  const end = performance.now() + waitMs;
  for (const key of keys) {
    if (store.keys().has(key)) continue;
    endsAt.set(key, end);
    undoneOf.set(key, undone);
    deleted.delete(key);
  }
  let closeMessage: (() => void) | undefined;
  // An error passed on would count as a refusal of what just went well.
  const refreshed = () => refresh?.().catch(console.error);
  const isNew = store.hold({
    keys,
    waitMs,
    send: async () => {
      closeMessage?.();
      // Too late it may still have deleted the thing that is back in its list.
      const answer = request(send, () => void refreshed());
      underWay.add(answer);
      await answer.finally(() => underWay.delete(answer));
      if (!refresh) return;
      for (const key of keys) deleted.add(key);
      changed();
      await new Promise((resolve) => setTimeout(resolve, closingMs));
      await refreshed();
      await pagesUpdated();
    },
    failed: (error) => {
      const reason = (errorMessage ?? words.errorMessage)(error);
      tellRefusal({ name, reason }, words);
      void refreshed();
    },
  });
  if (!isNew) return;
  feel("press");
  if (message === undefined) return;
  closeMessage = showSnackbar({
    message,
    undoMs: waitMs,
    undoMsLeft: () => end - performance.now(),
    action: { label: words.undoLabel, onPress: () => undo(...keys) },
  });
  const stop = store.subscribe(() => {
    if (keys.some((key) => store.keys().has(key))) return;
    stop();
    closeMessage?.();
  });
}

/** The app's deletions that wait, on top of the store that the web shares. */
export const heldDeletions = {
  hold,
  undo,
  /**
   * As `undo`, for something new that takes the place of the deletion: what
   * was pressed is that, not "Undo". False while the deletion is being sent.
   */
  drop: store.undo,
  keys: store.keys,
  phase(key: HeldKey): HeldPhase {
    if (!store.keys().has(key)) return "none";
    if (deleted.has(key)) return "gone";
    return store.sending().has(key) ? "sending" : "held";
  },
  /** Changes when a thing is held anew. */
  endsAt: (key: HeldKey) => endsAt.get(key),
  /** How long a held thing can still be taken back. */
  msLeft: (key: HeldKey) => (endsAt.get(key) ?? 0) - performance.now(),
  /**
   * How high the row of a held thing was, for one that is mounted again
   * meanwhile; 0 when that is not known.
   */
  height: (key: HeldKey) => heights.get(key) ?? 0,
  keepHeight(key: HeldKey, height: number) {
    if (store.keys().has(key)) heights.set(key, height);
  },
  subscribe(listener: () => void) {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  },
};

/**
 * Sends what is held, and waits for the answers but not for the lists. A change
 * for the queue is in there before this returns.
 */
export async function flushHeld() {
  void store.flush();
  await Promise.allSettled(underWay);
}

// The system may stop the app at any time from then on. `inactive` is only the
// Control Centre, a call or the app switcher.
AppState.addEventListener("change", (state) => {
  if (state === "background") void flushHeld();
});

// An expired session keeps its person, for whom the queue still takes changes.
// What needs the server fails and is not deleted.
onSessionChange(() => {
  if (getSession().token === null) void flushHeld();
});

// Whoever comes next must not send it.
onSessionReset(() => {
  for (const key of store.keys()) store.undo(key);
});

/**
 * Deletions that can be undone for ten seconds before they are sent, or for
 * longer while a screen reader is on. What is held has to leave its list at
 * once: show it in a `HeldRow`, or leave out what it `has`. The phone's copy
 * does not change until then.
 */
export function useHeld() {
  const { t } = useTranslation(["common", "sync"]);
  const errorMessage = useErrorMessage();
  const held = useSyncExternalStore(heldDeletions.subscribe, store.keys);
  return {
    has: (key: HeldKey) => held.has(key),
    undo: (key: HeldKey) => undo(key),
    hold: (options: HoldOptions) =>
      hold(options, {
        undoLabel: t("action.undo"),
        errorMessage,
        notDeleted: (name, reason) => t("errors.notDeleted", { name, reason }),
        notDeletedBoth: (first, second, reason) =>
          t("sync:notDeletedBoth", { first, second, reason }),
        notDeletedMany: (number, reason) =>
          t("sync:notDeletedMany", { number, reason }),
      }),
  };
}
