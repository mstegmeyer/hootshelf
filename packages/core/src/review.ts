/** The longest note a member may write on a finished book, in characters. */
export const maxReviewNote = 2000;

type Review = { rating: number | null; note: string | null };

/**
 * The rating and the note as anybody gets to see them. A book marked as read
 * too early keeps them while it is being read, for when it is finished.
 */
export const shownReview = ({
  status,
  rating,
  note,
}: Review & { status: string }): Review =>
  status === "read" || status === "abandoned"
    ? { rating, note }
    : { rating: null, note: null };

/**
 * The mean of the ratings given, to one decimal; unrated reads (null) do not
 * count, and without any rating there is no average (null).
 */
export function averageRating(ratings: readonly (number | null)[]) {
  const given = ratings.filter((rating) => rating !== null);
  if (given.length === 0) return null;
  const sum = given.reduce((total, rating) => total + rating, 0);
  return Math.round((sum / given.length) * 10) / 10;
}

/**
 * The first line of a note with text, trimmed, as the household's lists show
 * it; "" when it has none.
 */
export function firstLine(note: string) {
  return (
    note
      .split("\n")
      .find((line) => line.trim() !== "")
      ?.trim() ?? ""
  );
}
