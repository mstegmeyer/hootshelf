import { listLibrary } from "../../data/library.ts";
import { readOnce } from "../../data/read-once.ts";
import { useLocalData } from "../../use-local-data.ts";
import { heldBook } from "../books/removal.ts";
import { useSession } from "../session/session.ts";
import { useHeld } from "../sync/held.ts";
import { useLibraryQuery } from "./library-query.ts";

// The list and the filter sheet above it ask for the same books at every tap.
const readLibrary = readOnce(listLibrary);

/**
 * The books that the Library's search and filters leave, without those about
 * to go. What is said about their number goes by this list.
 */
export function useShownBooks() {
  const userId = useSession().user?.id ?? "";
  const query = useLibraryQuery();
  const { items } = useLocalData((db) => readLibrary(db, userId, query));
  const { has } = useHeld();
  return items.filter(({ id }) => !has(heldBook(id)));
}
