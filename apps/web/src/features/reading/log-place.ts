import { replacedBy, type Totals } from "@hootshelf/core";
import { ApiError, api, unwrap } from "../../lib/api";
import { outlivesPage } from "../../lib/page-left";
import type { Place } from "./place-saver";

/** Takes an entry that is gone already as removed. */
export async function removeEntry(
  bookId: string,
  id: string,
  options: { init: RequestInit } = outlivesPage,
) {
  try {
    await unwrap(
      api.reading.books[":bookId"].progress[":id"].$delete(
        { param: { bookId, id } },
        options,
      ),
    );
  } catch (error) {
    if (!(error instanceof ApiError && error.status === 404)) throw error;
  }
}

/**
 * Logs a place by hand. The entries of that day that are further on go, as one
 * of them would stay the place reached. A book just finished stays finished.
 */
export async function logPlace(
  bookId: string,
  sent: Place & { date: string; readingId?: string; pageCount?: number },
  totals: Totals,
) {
  const state = await unwrap(
    api.reading.books[":bookId"].progress.$post(
      { param: { bookId }, json: sent },
      outlivesPage,
    ),
  );
  if (state.current?.status !== "reading") return state;
  const entry = { page: null, time: null, ...sent };
  const further = replacedBy(state.current.entries, entry, totals);
  await Promise.all(further.map(({ id }) => removeEntry(bookId, id)));
  return state;
}
