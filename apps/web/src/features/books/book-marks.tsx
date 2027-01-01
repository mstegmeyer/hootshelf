import { BookMarksCard } from "../marks/book-marks-card";
import { SharedHighlightsCard } from "../marks/shared-highlights-card";
import type { BookDetail } from "./queries";

/** What the household and you have marked in the book. */
export function BookMarks({ book }: { book: BookDetail }) {
  return (
    <>
      <SharedHighlightsCard book={book} />
      <BookMarksCard book={book} />
    </>
  );
}
