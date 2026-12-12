import { useSyncExternalStore } from "react";
import type { Chapter } from "../../data/pages.ts";
import type {
  EngineHandle,
  Hit,
  HitPage,
  Place,
  Target,
} from "./engine-types.ts";
import { jumped, type Moves, moved, startMoves } from "./moves.ts";
import type { VisibleRange } from "./reader-support";

export type ReaderSearch = {
  query: string;
  hits: Hit[];
  more: boolean;
  total: number | null;
  supported: boolean;
  busy: boolean;
};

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
let latestSearch = 0;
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
  latestSearch += 1;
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
  latestSearch += 1;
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

function searchAnswer(page: HitPage, previous: Hit[]): Partial<ReaderSearch> {
  return {
    hits: [...previous, ...page.hits],
    more: page.more,
    total: page.total,
    supported: page.supported,
    busy: false,
  };
}

/** Starts a search; a blank query clears it. Answers of an older search are dropped. */
export async function searchInReader(query: string): Promise<void> {
  const trimmed = query.trim();
  const mine = ++latestSearch;
  engine()?.cancelSearch();
  if (!trimmed) {
    updateReaderSession({ search: null });
    return;
  }
  updateReaderSession({
    search: {
      query: trimmed,
      hits: [],
      more: false,
      total: null,
      supported: true,
      busy: true,
    },
  });
  const page = await engine()?.search(trimmed);
  if (mine !== latestSearch || !session?.search || !page) return;
  updateReaderSession({
    search: { ...session.search, ...searchAnswer(page, []) },
  });
}

/** Fetches the next page of hits, one request at a time. */
export async function moreSearchResults(): Promise<void> {
  const current = session?.search;
  if (!current || current.busy || !current.more) return;
  const mine = latestSearch;
  updateReaderSession({ search: { ...current, busy: true } });
  const page = await engine()?.searchMore();
  if (mine !== latestSearch || !session?.search || !page) return;
  updateReaderSession({
    search: { ...session.search, ...searchAnswer(page, current.hits) },
  });
}
