import { useSyncExternalStore } from "react";
import { useHeldDeletions } from "../../lib/held";
import { heldBook } from "./removal";

const bookKey = heldBook("");

/** The ids of the books about to go, which no list and no count has any more. */
export function useHeldBooks() {
  const { subscribe, keys } = useHeldDeletions();
  return [...useSyncExternalStore(subscribe, keys)]
    .filter((key) => key.startsWith(bookKey))
    .map((key) => key.slice(bookKey.length));
}
