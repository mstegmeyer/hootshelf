import { useSyncExternalStore } from "react";
import type { Chapter } from "../../data/pages.ts";
import type { EngineHandle, Place, Target } from "./engine-types.ts";
import { jumped, type Moves, moved, startMoves } from "./moves.ts";
import type { VisibleRange } from "./reader-support";
import { createSearchStore, type ReaderSearch } from "./search-store.ts";

export type { ReaderSearch };

export type ReaderSession = {
  bookId: string;
  fileId: string;
  title: string;
  pageCount: number | null;
  columns: 1 | 2;
  chapters: Chapter[];
  place: Place | null;
  range: VisibleRange | null;
  atEnd: boolean;
  backTo: Place | null;
  controlsShown: boolean;
  search: ReaderSearch | null;
};

let session: ReaderSession | null = null;
let moves: Moves<Place> = startMoves();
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

export function openReaderSession(
  base: Pick<
    ReaderSession,
    "bookId" | "fileId" | "title" | "pageCount" | "columns"
  >,
  handle: () => EngineHandle | null,
) {
  searchStore.reset();
  moves = startMoves();
  engine = handle;
  publish({
    ...base,
    chapters: [],
    place: null,
    range: null,
    atEnd: false,
    backTo: null,
    controlsShown: false,
    search: null,
  });
}

export function closeReaderSession() {
  searchStore.reset();
  moves = startMoves();
  engine = () => null;
  publish(null);
}

export function updateReaderSession(change: Partial<ReaderSession>) {
  if (session) publish({ ...session, ...change });
}

/** Records a location event; says whether to save it. A page turn hides the controls. */
export function readerMoved(place: Place): { save: boolean } {
  const result = moved(moves, place);
  moves = result.moves;
  updateReaderSession({
    place,
    backTo: moves.backTo,
    ...(result.turned && { controlsShown: false }),
  });
  return { save: result.save };
}

/** The engine is about to go to the saved place itself: its arrival is not a page turn and leaves no way back. */
export function readerJumping() {
  moves = jumped(moves, false);
}

/** Goes somewhere from the controls or a sheet, keeping the way back unless `remember` is false. */
export function jumpInReader(target: Target, remember = true) {
  moves = jumped(moves, remember);
  updateReaderSession({ backTo: moves.backTo });
  engine()?.goTo(target);
}

const searchStore = createSearchStore(
  () => engine(),
  (search) => updateReaderSession({ search }),
);

/** Starts a search; a blank query clears it. Answers of an older search are dropped. */
export function searchInReader(query: string): Promise<void> {
  return searchStore.search(query);
}

/** Fetches the next page of hits, one request at a time. */
export function moreSearchResults(): Promise<void> {
  return searchStore.more();
}
