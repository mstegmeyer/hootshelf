import { useQuery } from "@tanstack/react-query";
import { type HeldKey, useHeld, useHeldDeletions } from "../../lib/held";
import { type CurrentReading, myReadingQuery } from "./queries";

type Reached = Pick<CurrentReading, "page" | "time">;

/**
 * The keys of a removed entry while that can be undone: its own, and one that
 * says that its book has such entries.
 */
export const entryKeys = (
  bookId: string,
  entryId: string,
): [entry: HeldKey, book: HeldKey] => [`entry:${entryId}`, `entry:${bookId}`];

/**
 * Sends the removed entries of a book before it is finished: a removal of one
 * at the very end that comes later would take the finish back.
 */
export function useSendRemoved() {
  const { keys, send } = useHeldDeletions();
  return async (bookId: string) => {
    // Else it would wait for whatever else is being deleted.
    if (keys().has(`entry:${bookId}`)) await send(`entry:${bookId}`);
  };
}

/**
 * The entries of a book being read, those of them that count, and how far
 * these lead: an entry whose removal can still be undone counts no more.
 * `reached` is the place in the caller's list, which knows nothing of that.
 * The entries are there once they were asked for with `isWanted`.
 */
export function useLogged(bookId: string, reached: Reached, isWanted = false) {
  const { has } = useHeld();
  const isHeld = (id: string) => has(`entry:${id}`);
  const hasRemoved = isHeld(bookId);
  const { data } = useQuery({
    ...myReadingQuery(bookId),
    enabled: isWanted || hasRemoved,
  });
  const entries = data?.current?.entries ?? [];
  const logged = entries.filter(({ id }) => !isHeld(id));
  const last: Reached =
    hasRemoved && data ? (logged[0] ?? { page: null, time: null }) : reached;
  return { entries, logged, page: last.page, time: last.time };
}
