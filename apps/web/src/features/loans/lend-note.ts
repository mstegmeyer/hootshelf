/** What the lender should know before a book leaves the house. */
export type LendNote = {
  /** The lender's own place while reading the book, `null` when not reading. */
  mine: { page: number | null; time: number | null } | null;
  /** Other members reading the book, by name. */
  reading: string[];
  /** Other members who want to read the book, by name. */
  wanting: string[];
};

type Mine = { status: string; page: number | null; time: number | null };
type Member = { user: { name: string }; status: string };

/**
 * Who in the household is reading or waiting for the book, from the lender's
 * current read-through and the other members' statuses; `null` when nobody is.
 */
export function lendNote(
  mine: Mine | null | undefined,
  members: readonly Member[],
): LendNote | null {
  const named = (status: string) =>
    members.filter((m) => m.status === status).map((m) => m.user.name);
  const note: LendNote = {
    mine:
      mine?.status === "reading" ? { page: mine.page, time: mine.time } : null,
    reading: named("reading"),
    wanting: named("want"),
  };
  return note.mine || note.reading.length > 0 || note.wanting.length > 0
    ? note
    : null;
}
