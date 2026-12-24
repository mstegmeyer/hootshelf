import { BookMarksCard } from "../marks/book-marks-card";
import { HouseholdReading, YourReading } from "../reading/book-reading";
import type { BookDetail } from "./queries";

/**
 * The right-hand column of the book page. Below the widest layout the
 * column dissolves, and "Reading progress" and "Household" follow the header,
 * above the copies and files.
 */
export function BookAside({ book }: { book: BookDetail }) {
  return (
    <>
      <YourReading book={book} />
      <HouseholdReading book={book} />
      <BookMarksCard book={book} />
    </>
  );
}
