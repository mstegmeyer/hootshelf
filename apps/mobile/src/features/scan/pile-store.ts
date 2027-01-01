import { actionTimes } from "@hootshelf/core";
import { t } from "i18next";
import { useSyncExternalStore } from "react";
import type { ToAddDestination } from "../../data/schema.ts";
import {
  keepToAdd,
  listToAdd,
  removeToAdd,
  scanKey,
  setDestination,
  type ToAddEntry,
} from "../../data/to-add.ts";
import { localDb } from "../../local-db.ts";
import { settle, takeBack } from "../add/take-back.ts";
import { takeBackServer } from "../add/tell-added.ts";
import {
  lookupIsbn,
  rememberedLocation,
  rememberLocation,
} from "../books/add-book-flow.ts";
import type { Ownership } from "../books/ownership.tsx";
import { getSession, onSessionReset } from "../session/session.ts";
import { showSnackbar } from "../shell/snackbar.tsx";
import { refresh } from "../sync/refresh.ts";
import { toDestination, toOwnership } from "./destination.ts";
import { holdings, localMatch, scanOutcome } from "./pile-rules.ts";
import {
  type Answer,
  createLookups,
  shelve,
  stopShelving,
  undoPile,
} from "./shelve.ts";

// What the pile knows beside the "To add" list, which holds its books. Outside
// the screens: a run goes on when the scanner is closed.

/** What the tray says of the latest thing that happened. */
export type Told =
  | { kind: "scanned"; key: string }
  | { kind: "onPile" }
  | { kind: "notIsbn" }
  | { kind: "owned"; entry: ToAddEntry; match: Parameters<typeof holdings>[0] }
  | { kind: "removed"; entry: ToAddEntry; title: string };

type Found = Awaited<ReturnType<typeof lookupIsbn>>;

type State = {
  /** What the place's pill says; null until somebody has chosen. */
  ownership: Ownership | null;
  told: Told | null;
  answers: Map<string, Answer<Found>>;
  /** Which book of the household an entry is, where the person had to say. */
  chosen: Map<string, string | null>;
  /** Why the last run left an entry on the pile. */
  failures: Map<string, Error>;
};

const empty = (): State => ({
  ownership: null,
  told: null,
  answers: new Map(),
  chosen: new Map(),
  failures: new Map(),
});

let state = empty();
const listeners = new Set<() => void>();

function set(next: Partial<State>) {
  state = { ...state, ...next };
  for (const listener of listeners) listener();
}

export const pileLookups = createLookups<Found>(lookupIsbn, () =>
  set({ answers: pileLookups.all() }),
);

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export const usePileState = () => useSyncExternalStore(subscribe, () => state);

/** A seq is used again once the last entry is gone, its time of scan is not. */
export const entryKey = (entry: ToAddEntry) =>
  `${scanKey(entry.seq)}:${entry.isbn13}:${entry.scannedAt}`;

/** Where the pile goes: as chosen, as it was left, or to the last place. */
export function pileOwnership(
  chosen: Ownership | null,
  entries: ToAddEntry[],
): Ownership {
  if (chosen) return chosen;
  const [first] = entries;
  if (first) {
    const left = toOwnership(first.destination);
    const { person } = left;
    return person && "name" in person && !person.name
      ? { ...left, person: null }
      : left;
  }
  return {
    kind: "library",
    locationId: rememberedLocation(),
    format: null,
    person: null,
  };
}

export function choosePlace(ownership: Ownership) {
  set({ ownership });
  setDestination(
    localDb,
    listToAdd(localDb).map(({ seq }) => seq),
    toDestination(ownership),
  );
  if (ownership.kind === "library") rememberLocation(ownership.locationId);
}

export const chooseEdition = (key: string, bookId: string | null) =>
  set({ chosen: new Map(state.chosen).set(key, bookId) });

function put(isbn13: string, destination: ToAddDestination) {
  const scannedAt = Date.now();
  const seq = keepToAdd(localDb, { isbn13, destination, scannedAt });
  const key = entryKey({ seq, isbn13, destination, scannedAt });
  set({ told: { kind: "scanned", key } });
  return key;
}

/** A barcode was read; `isbn13` is null for one of no book. */
export function readScan(isbn13: string | null) {
  const entries = listToAdd(localDb);
  const destination = toDestination(pileOwnership(state.ownership, entries));
  const owned = isbn13
    ? localMatch(localDb, getSession().user?.id ?? "", isbn13)
    : null;
  const outcome = scanOutcome(isbn13, entries, owned, destination);
  if (!isbn13 || outcome === "notIsbn") set({ told: { kind: "notIsbn" } });
  else if (outcome === "onPile") set({ told: { kind: "onPile" } });
  else if (outcome === "owned") {
    const entry = { seq: 0, isbn13, destination, scannedAt: Date.now() };
    set({ told: { kind: "owned", entry, match: owned } });
  } else put(isbn13, destination);
  return outcome;
}

/** The household turns out to have it: it does not stay on the pile. */
export function dropOwned(
  entry: ToAddEntry,
  match: Parameters<typeof holdings>[0],
) {
  // One that a run could not add turns out to have arrived after all.
  if (state.failures.has(entryKey(entry))) already += 1;
  removeToAdd(localDb, entry.seq);
  set({ told: { kind: "owned", entry, match } });
}

export function oneMore({
  entry,
  match,
}: Extract<Told, { kind: "owned" }>): void {
  const key = put(entry.isbn13, {
    ...entry.destination,
    had: holdings(match, entry.destination),
  });
  // Which book it is has been said with that.
  if (match) chooseEdition(key, match.book.id);
}

export function takeOff(entry: ToAddEntry, title: string) {
  removeToAdd(localDb, entry.seq);
  set({ told: { kind: "removed", entry, title } });
}

export function putBack(entry: ToAddEntry) {
  put(entry.isbn13, entry.destination);
}

// The run.

type Added = Awaited<ReturnType<typeof shelve>>["added"];

/** What runs added that nobody has been told of yet. */
let added: Added = [];
let already = 0;
let message: (count: number) => string = String;
let running: Promise<number> | null = null;
let open = false;
/** Counts the sign-outs, after which a run's answer is nobody's. */
let signedOut = 0;

export const isShelving = () => running !== null;

async function tell() {
  const books = added;
  const count = books.length + already;
  added = [];
  already = 0;
  if (count === 0) return;
  const text = message(count);
  const userId = getSession().user?.id ?? "";
  // Undo works on the copy, which has to have the books first.
  const copied = books.length > 0 && (await refresh());
  if (getSession().user?.id !== userId) return;
  if (!copied) {
    showSnackbar({ message: text });
    return;
  }
  const made = books.map((each) => settle(localDb, userId, each));
  showSnackbar({
    message: text,
    action: {
      label: t("action.undo", { ns: "common" }),
      onPress: () =>
        void undoPile(made, (each) =>
          takeBack(localDb, userId, each, takeBackServer),
        ).then((stayed) => {
          // Those the household had before this run are not taken back either.
          const left = stayed + count - made.length;
          if (left > 0) {
            showSnackbar({
              message: t("pile.stayed", { ns: "scan", count: left }),
            });
          }
        }),
    },
    undoMs: actionTimes.undo,
  });
}

/**
 * Sends the pile; how many stay on it. A second call waits for the run that is
 * under way. `words` names the number of books that went.
 */
export function shelvePile(
  entries: Parameters<typeof shelve>[0],
  send: Parameters<typeof shelve>[1],
  words: (count: number) => string,
) {
  if (running) return running;
  message = words;
  const own = signedOut;
  set({ failures: new Map() });
  const keys = new Map(
    listToAdd(localDb).map((entry) => [entry.seq, entryKey(entry)]),
  );
  running = shelve(entries, send, (seq) => removeToAdd(localDb, seq))
    .then((result) => {
      // Signed out meanwhile: none of this is the next person's.
      if (own !== signedOut) return 0;
      added.push(...result.added);
      already += result.already;
      const failures = new Map<string, Error>();
      for (const { seq, error } of result.failed) {
        const key = keys.get(seq) ?? "";
        failures.set(key, error);
        // The server may have it: a retry looks it up first.
        pileLookups.forget(key);
      }
      set({ failures, told: null });
      if (failures.size === 0 || !open) void tell();
      return failures.size;
    })
    .finally(() => {
      running = null;
    });
  return running;
}

/** While the pile is on the screen; the returned function says it has left. */
export function openPile() {
  open = true;
  return () => {
    open = false;
    if (running) return;
    void tell();
    pileLookups.clear();
    // Which book it is gets asked again.
    set(empty());
  };
}

onSessionReset(() => {
  signedOut += 1;
  stopShelving();
  added = [];
  already = 0;
  pileLookups.clear();
  set(empty());
});
