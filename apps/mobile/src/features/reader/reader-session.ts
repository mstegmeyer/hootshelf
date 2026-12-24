import { useSyncExternalStore } from "react";
import type { Chapter, PositionMark } from "../../data/pages.ts";
import { onSessionReset } from "../session/session.ts";
import type { EngineHandle, Place, Target } from "./engine-types.ts";
import {
  farMove,
  jumped,
  keepRange,
  type Moves,
  moved,
  noRanges,
  type Ranges,
  reflowed,
  startMoves,
  stillJumping,
} from "./moves.ts";
import type { ShownText, VisibleRange } from "./reader-support";
import { createSearchStore, type ReaderSearch } from "./search-store.ts";

export type { ReaderSearch };

export type ReaderSession = {
  bookId: string;
  fileId: string;
  title: string;
  /** The pages the reader shows: the library's page count for an EPUB (null without one), the file's own for a PDF. */
  pageCount: number | null;
  columns: 1 | 2;
  chapters: Chapter[];
  /** Where an EPUB's files start in the book; empty for a PDF. */
  files: PositionMark[];
  place: Place | null;
  /** The text of the page shown (EPUB), for bookmarks. */
  shown: ShownText | null;
  range: VisibleRange | null;
  atEnd: boolean;
  backTo: Place | null;
  controlsShown: boolean;
  search: ReaderSearch | null;
  /** The search hit last gone to (its locator), marked on its page until the next page turn, another jump or a cleared search. */
  hit: string | null;
};

let session: ReaderSession | null = null;
let identity: object | null = null;
let requestedUntil = 0;
let controlsKept = false;
let moves: Moves<Place> = startMoves();
let ranges: Ranges = noRanges;
let engine: () => EngineHandle | null = () => null;
const listeners = new Set<() => void>();

function publish(next: ReaderSession | null) {
  session = next;
  for (const listener of listeners) listener();
}

/** The open reader, for its controls and the sheets over it. */
export function useReaderSession(): ReaderSession | null {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => session,
  );
}

/** While a screen reader is on, the controls are the only way around, so nothing hides them. */
export function keepReaderControls(kept: boolean) {
  controlsKept = kept;
  if (kept) updateReaderSession({ controlsShown: true });
}

/** Hides the controls unless a screen reader is on. */
export function hideReaderControls() {
  if (!controlsKept) updateReaderSession({ controlsShown: false });
}

/** Whether a reader is open or was asked for a moment ago, so that a second one is not pushed under it. */
export function readerBusy(): boolean {
  return session !== null || Date.now() < requestedUntil;
}

/** Marks a reader screen as on its way until its session opens. */
export function readerRequested() {
  requestedUntil = Date.now() + 1000;
}

/** Opens the session; the returned identity closes it, and only it. */
export function openReaderSession(
  base: Pick<
    ReaderSession,
    "bookId" | "fileId" | "title" | "pageCount" | "columns"
  >,
  handle: () => EngineHandle | null,
): object {
  requestedUntil = 0;
  searchStore.reset();
  moves = startMoves();
  ranges = noRanges;
  engine = handle;
  identity = {};
  const own = identity;
  publish({
    ...base,
    chapters: [],
    files: [],
    place: null,
    shown: null,
    range: null,
    atEnd: false,
    backTo: null,
    controlsShown: controlsKept,
    search: null,
    hit: null,
  });
  return own;
}

/** Closes the session only if it is still the one `openReaderSession` returned `own` for. */
export function closeReaderSession(own: object) {
  if (identity === own) endReaderSession();
}

function endReaderSession() {
  identity = null;
  searchStore.reset();
  moves = startMoves();
  ranges = noRanges;
  engine = () => null;
  publish(null);
}

export function updateReaderSession(change: Partial<ReaderSession>) {
  if (change.range) ranges = keepRange(ranges, change.range);
  if (session) publish({ ...session, ...change });
}

/** Where a place is by the engine's screens, as the visible ranges are. */
const screenOf = (place: Place) => place.epub?.screen ?? place.fraction;

/**
 * Records a location event; says whether to save it and whether the person
 * turned a page. A page turn hides the controls. A move that does not adjoin
 * the screen left is a jump, as a link is.
 */
export function readerMoved(place: Place): { save: boolean; turned: boolean } {
  // A reader still on screen after its session ended keeps nothing.
  if (identity === null) return { save: false, turned: false };
  const far = moves.last !== null && farMove(screenOf(place), ranges);
  const result = moved(
    moves,
    place,
    Date.now(),
    far,
    (a, b) => Math.abs(screenOf(a) - screenOf(b)) < 1e-6,
  );
  moves = result.moves;
  updateReaderSession({
    place,
    backTo: moves.backTo,
    ...(result.turned && { hit: null }),
  });
  if (result.turned) hideReaderControls();
  return { save: result.save, turned: result.turned };
}

/** The place last recorded, now counted by the text of its page. */
export function readerCounted(place: Place) {
  if (identity === null) return;
  moves = { ...moves, last: place };
  updateReaderSession({ place });
}

/** The engine is about to go to the saved place itself: its arrival is not a page turn and leaves no way back. */
export function readerJumping() {
  moves = jumped(moves, false, Date.now());
}

/** The reader is about to arrive somewhere the person did not turn to, with the way back kept (a link in a PDF). */
export function readerLinking() {
  moves = jumped(moves, true, Date.now());
}

/** The engine goes to a jump's place a second time, see `stillJumping`. */
export function readerStillJumping() {
  moves = stillJumping(moves, Date.now());
}

/** The text is about to relay out (text size, typeface or room changed): the locations it reports for a moment are not page turns. */
export function readerReflowing() {
  moves = reflowed(moves, Date.now());
  ranges = noRanges;
}

/** Nothing reported so far was read: the next location is a first one. */
export function readerStartingOver() {
  moves = startMoves();
}

/** Goes somewhere from the controls or a sheet, keeping the way back unless `remember` is false. */
export function jumpInReader(target: Target, remember = true) {
  moves = jumped(moves, remember, Date.now());
  if (session?.hit) updateReaderSession({ hit: null });
  engine()?.goTo(target);
}

/** Goes to a search hit, keeping the way back, and marks its text there. */
export function showHit(locator: string) {
  jumpInReader({ locator });
  updateReaderSession({ hit: locator });
}

const searchStore = createSearchStore(
  () => engine(),
  (search) => updateReaderSession({ search }),
);

/** Starts a search; a blank query clears it and its hit's mark. Answers of an older search are dropped. */
export function searchInReader(query: string): Promise<void> {
  if (!query.trim() && session?.hit) updateReaderSession({ hit: null });
  return searchStore.search(query);
}

/** Fetches the next page of hits, one request at a time. */
export function moreSearchResults(): Promise<void> {
  return searchStore.more();
}

// The phone's copy is about to be emptied, maybe for someone else: a reader
// still on screen must not save the person's place into it.
onSessionReset(() => {
  requestedUntil = 0;
  endReaderSession();
});
