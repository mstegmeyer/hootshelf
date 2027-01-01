import { takeBackParts } from "@hootshelf/core";
import { api, unwrap } from "../../lib/api";
import type { Made } from "../books/add-book-flow";
import { fetchBook } from "../books/queries";

export const canTakeBack = (made: Made) =>
  made.newBook ||
  made.copyIds.length > 0 ||
  made.loanId !== undefined ||
  made.wished === true ||
  made.started === true;

/**
 * Removes what an adding made and nothing else. "kept" when something of it
 * stays, because somebody has lent or read it since.
 */
export async function takeBack(
  bookId: string,
  made: Made,
): Promise<"gone" | "kept"> {
  let kept = false;
  const status = made.wished ? "want" : made.started ? "reading" : null;
  if (status) {
    const param = { bookId };
    const { current } = await unwrap(
      api.reading.books[":bookId"].$get({ param }),
    );
    // A page logged since would go with the read-through.
    if (
      current?.status === status &&
      current.page === null &&
      current.time === null
    ) {
      await unwrap(
        api.reading.books[":bookId"].$delete({
          param,
          query: { readingId: current.id, status },
        }),
      );
    } else if (current) kept = true;
  }
  let loanId = made.loanId;
  if (made.borrowed) {
    const loans = await unwrap(api.loans.borrowed.$get({ query: { bookId } }));
    loanId = loans.items[0]?.id;
  }
  if (loanId) {
    await unwrap(api.loans[":id"].$delete({ param: { id: loanId } }));
  }
  // The server deletes a book with its last loan or status.
  if (made.copyIds.length === 0) return kept ? "kept" : "gone";
  const parts = takeBackParts(
    { copyIds: made.copyIds, files: [] },
    await fetchBook(bookId),
  );
  if (parts.copyIds.length > 0) {
    await unwrap(
      api.books.remove.$post({
        json: {
          bookIds: [bookId],
          only: { copyIds: parts.copyIds, files: [] },
        },
      }),
    );
  }
  return kept || parts.kept ? "kept" : "gone";
}
