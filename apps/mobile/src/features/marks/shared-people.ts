import {
  listSharedHighlights,
  type SharedHighlight,
} from "../../data/marks.ts";
import { useLocalData } from "../../use-local-data.ts";
import { useSyncState } from "../sync/refresh.ts";

export type Sharer = { id: string; name: string; count: number };

/** What others share in a book, and who they are. */
export function useShared(bookId: string) {
  const offered = useSyncState().highlights;
  const stored = useLocalData((db) => listSharedHighlights(db, bookId));
  const shared: SharedHighlight[] = offered ? stored : [];
  const people = new Map<string, Sharer>();
  for (const { userId, userName } of shared) {
    const count = (people.get(userId)?.count ?? 0) + 1;
    people.set(userId, { id: userId, name: userName, count });
  }
  return { shared, sharers: [...people.values()] };
}
