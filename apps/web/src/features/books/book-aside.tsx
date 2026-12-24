import { BookMarksCard } from "../marks/book-marks-card";
import { SharedHighlightsCard } from "../marks/shared-highlights-card";
import { HouseholdReading } from "../reading/book-reading";
import type { BookDetail } from "./queries";

/**
 * The right-hand column of the book page. Below the widest layout the
 * column dissolves, and "Household" and the marks follow your reading,
 * above the copies and files.
 */
export function BookAside({ book }: { book: BookDetail }) {
  return (
    <>
      <HouseholdReading book={book} />
      <SharedHighlightsCard book={book} />
      <BookMarksCard book={book} />
    </>
  );
}
