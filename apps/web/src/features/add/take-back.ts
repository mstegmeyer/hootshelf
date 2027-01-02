import { takeBackParts } from "@hootshelf/core";
import { api, unwrap } from "../../lib/api";
import { ignoreGone } from "../../lib/held";
import type { Made } from "../books/add-book-flow";
import { fetchBook } from "../books/queries";

export const canTakeBack = (made: Made) =>
  made.newBook ||
  made.copyIds.length > 0 ||
  (made.files?.length ?? 0) > 0 ||
  made.loanId !== undefined ||
  made.wished === true ||
  made.started === true;

/** Null where the book went with what was removed from it. */
const unlessGone = <T>(request: Promise<T>) =>
  request.catch((error: Error) => {
    ignoreGone(error);
    return null;
  });

/**
 * Removes what an adding made and nothing else. What is gone already, as after
 * an answer that was lost, counts as removed. "kept" when something of it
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
    const state = await unlessGone(
      unwrap(api.reading.books[":bookId"].$get({ param })),
    );
    const current = state?.current;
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
      ).catch(ignoreGone);
    } else if (current) kept = true;
  }
  let loanId = made.loanId;
  if (made.borrowed) {
    const loans = await unwrap(api.loans.borrowed.$get({ query: { bookId } }));
    loanId = loans.items[0]?.id;
  }
  if (loanId) {
    await unwrap(api.loans[":id"].$delete({ param: { id: loanId } })).catch(
      ignoreGone,
    );
  }
  // The server deletes a book with its last loan or status.
  const files = made.files ?? [];
  if (made.copyIds.length === 0 && files.length === 0) {
    return kept ? "kept" : "gone";
  }
  const book = await unlessGone(fetchBook(bookId));
  if (!book) return kept ? "kept" : "gone";
  const parts = takeBackParts({ copyIds: made.copyIds, files }, book);
  if (parts.copyIds.length > 0 || parts.files.length > 0) {
    await unwrap(
      api.books.remove.$post({
        json: {
          bookIds: [bookId],
          only: { copyIds: parts.copyIds, files: parts.files },
        },
      }),
    ).catch(ignoreGone);
  }
  return kept || parts.kept ? "kept" : "gone";
}

/** What `takeBack` removes of a file that a book was given. */
export async function madeOfFile(
  bookId: string,
  fileId: string,
): Promise<Made> {
  const { files } = await fetchBook(bookId);
  return {
    newBook: false,
    copyIds: [],
    files: files
      .filter((file) => file.id === fileId)
      .map(({ id, createdAt }) => ({ id, createdAt })),
  };
}
