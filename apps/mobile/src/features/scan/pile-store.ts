import { actionTimes } from "@hootshelf/core";
import { t } from "i18next";
import { useSyncExternalStore } from "react";
import type { ToAddDestination } from "../../data/schema.ts";
import {
  getToAdd,
  keepToAdd,
  listToAdd,
  markToAdd,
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
import { errorCode } from "../server/call.ts";
import { getSession, onSessionReset } from "../session/session.ts";
import { isScreenReaderOn } from "../shell/screen-reader.ts";
import { showSnackbar } from "../shell/snackbar.tsx";
import { heldDeletions } from "../sync/held.ts";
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
  | { kind: "owned"; dropped: Dropped[] }
  | { kind: "removed"; entry: ToAddEntry; title: string };

/** A book that did not go on the pile, or left it, as the household has it. */
type Dropped = { entry: ToAddEntry; match: Parameters<typeof holdings>[0] };

/** What a run added, told in the scanner while it is open. */
type Report = { message: string; undo?: () => void };

type Found = Awaited<ReturnType<typeof lookupIsbn>>;

type State = {
  /** What the place's pill says; null until somebody has chosen. */
  ownership: Ownership | null;
  told: Told | null;
  report: Report | null;
  answers: Map<string, Answer<Found>>;
  /** Which book of the household an entry is, where the person had to say. */
  chosen: Map<string, string | null>;
  /** Why the last run left an entry on the pile. */
  failures: Map<string, Error>;
};

const empty = (): State => ({
  ownership: null,
  told: null,
  report: null,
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

/** A stored destination as the place's pill shows it. */
export function ownershipOf(destination: ToAddDestination): Ownership {
  const ownership = toOwnership(destination);
  const { person } = ownership;
  return person && "name" in person && !person.name
    ? { ...ownership, person: null }
    : ownership;
}

/** Where the next scan goes: as chosen in the pill, else to the last place. */
export const nextOwnership = (chosen: Ownership | null): Ownership =>
  chosen ?? {
    kind: "library",
    locationId: rememberedLocation(),
    format: null,
    person: null,
  };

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
  const destination: ToAddDestination = {
    ...toDestination(nextOwnership(state.ownership)),
    pile: true,
  };
  const owned = isbn13
    ? localMatch(localDb, getSession().user?.id ?? "", isbn13)
    : null;
  const outcome = scanOutcome(isbn13, listToAdd(localDb), owned, destination);
  if (!isbn13 || outcome === "notIsbn") set({ told: { kind: "notIsbn" } });
  else if (outcome === "onPile") set({ told: { kind: "onPile" } });
  else if (outcome === "owned") {
    const entry = { seq: 0, isbn13, destination, scannedAt: Date.now() };
    set({ told: { kind: "owned", dropped: [{ entry, match: owned }] } });
  } else put(isbn13, destination);
  return outcome;
}

/** The household turns out to have them: they do not stay on the pile. */
export function dropOwned(dropped: Dropped[]) {
  for (const { entry } of dropped) {
    // One that a run could not add turns out to have arrived after all.
    if (state.failures.has(entryKey(entry))) already += 1;
    removeToAdd(localDb, entry.seq);
  }
  const before = state.told?.kind === "owned" ? state.told.dropped : [];
  set({ told: { kind: "owned", dropped: [...before, ...dropped] } });
}

export function oneMore(dropped: Dropped[]) {
  for (const { entry, match } of dropped) {
    const key = put(entry.isbn13, {
      ...entry.destination,
      had: holdings(match, entry.destination),
      pile: true,
    });
    // Which book it is has been said with that.
    if (match) chooseEdition(key, match.book.id);
  }
}

/** As `oneMore`, for one that stayed on the pile. */
export function keepOneMore({ entry, match }: Dropped) {
  markToAdd(localDb, entry.seq, holdings(match, entry.destination));
  const key = entryKey(entry);
  const failures = new Map(state.failures);
  failures.delete(key);
  set({ failures });
  if (match) chooseEdition(key, match.book.id);
}

/** Asks again what could not be looked up. */
export const retryLookups = () =>
  pileLookups.retry((error) => errorCode(error) === "metadata_not_found");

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
type Run = { failed: number; destination: ToAddDestination | null };
let running: Promise<Run> | null = null;
/** How many screens show the pile. */
let open = 0;
/** Counts the sign-outs, after which a run's answer is nobody's. */
let signedOut = 0;
let reportTimer: ReturnType<typeof setTimeout> | undefined;

export const isShelving = () => running !== null;

function snack({ message, undo }: Report) {
  showSnackbar({
    message,
    ...(undo && {
      action: { label: t("action.undo", { ns: "common" }), onPress: undo },
      undoMs: actionTimes.held,
    }),
  });
}

/** In the scanner while it is open, as a message would lie behind it. */
function show(report: Report) {
  if (open === 0) {
    snack(report);
    return;
  }
  clearTimeout(reportTimer);
  set({ report });
  reportTimer = setTimeout(
    () => set({ report: null }),
    isScreenReaderOn() ? actionTimes.heldWithScreenReader : actionTimes.held,
  );
}

/** Says what runs have added, with Undo for all of it. */
export async function tellRun() {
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
    show({ message: text });
    return;
  }
  const made = books.map((each) => settle(localDb, userId, each));
  let pressed = false;
  const undo = () => {
    if (pressed) return;
    pressed = true;
    clearTimeout(reportTimer);
    set({ report: null });
    void undoPile(made, (each) =>
      takeBack(localDb, userId, each, takeBackServer),
    ).then((stayed) => {
      // Those the household had before this run are not taken back either.
      const left = stayed + count - made.length;
      if (left > 0) {
        show({ message: t("pile.stayed", { ns: "scan", count: left }) });
      }
    });
  };
  show({ message: text, undo });
}

/**
 * Sends the pile; how many stay on it. A second call waits for the run that is
 * under way. `words` names the number of books that went.
 */
export function shelvePile(
  entries: (Parameters<typeof shelve>[0][number] & { scannedAt: number })[],
  send: Parameters<typeof shelve>[1],
  words: (count: number) => string,
  destination: ToAddDestination | null,
) {
  if (running) return running;
  message = words;
  const own = signedOut;
  set({ failures: new Map() });
  const keys = new Map(entries.map((each) => [each.seq, entryKey(each)]));
  // Added or removed elsewhere meanwhile, or about to be removed.
  const listed = ({ seq }: { seq: number }) => {
    const now = getToAdd(localDb, seq);
    return (
      now !== null &&
      entryKey(now) === keys.get(seq) &&
      !heldDeletions.keys().has(scanKey(seq))
    );
  };
  running = shelve(entries, send, (seq) => removeToAdd(localDb, seq), listed)
    .then((result) => {
      // Signed out meanwhile: none of this is the next person's.
      if (own !== signedOut) return { failed: 0, destination };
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
      if (open === 0) void tellRun();
      return { failed: failures.size, destination };
    })
    .finally(() => {
      running = null;
    });
  return running;
}

/** While the pile is on the screen; the returned function says it has left. */
export function openPile() {
  open += 1;
  return () => {
    open -= 1;
    if (open > 0) return;
    const { report } = state;
    if (report?.undo) {
      clearTimeout(reportTimer);
      set({ report: null });
      snack(report);
    }
    if (running) return;
    void tellRun();
    pileLookups.clear();
    // Which book it is gets asked again; the place holds while books wait.
    set({
      ...empty(),
      ownership: listToAdd(localDb).length > 0 ? state.ownership : null,
    });
  };
}

onSessionReset(() => {
  signedOut += 1;
  clearTimeout(reportTimer);
  stopShelving();
  added = [];
  already = 0;
  pileLookups.clear();
  set(empty());
});
