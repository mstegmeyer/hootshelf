import { useEffect, useState } from "react";
import { userPrefixes } from "../../lib/storage";
import type { CurrentReading } from "../reading/queries";
import { lookingState } from "../reading/tracking";

/**
 * Whether the reader offers to finish the book on its last page: once for each
 * read-through, also after a reload.
 */
export function useFinishOffer(
  bookId: string | undefined,
  current: CurrentReading | null,
  atEnd: boolean,
) {
  const readThrough =
    current?.status === "reading" ? lookingState(current) : null;
  const [offered, setOffered] = useState<string>();
  useEffect(() => {
    if (!atEnd) return setOffered(undefined);
    if (!bookId || !readThrough) return;
    const key = userPrefixes.lastPage + bookId;
    if (localStorage.getItem(key) === readThrough) return;
    localStorage.setItem(key, readThrough);
    setOffered(readThrough);
  }, [bookId, readThrough, atEnd]);
  return {
    shown: atEnd && offered !== undefined && offered === readThrough,
    dismiss: () => setOffered(undefined),
  };
}
