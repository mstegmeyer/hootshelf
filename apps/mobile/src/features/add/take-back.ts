import { and, desc, eq, isNull } from "drizzle-orm";
import { getBook } from "../../data/library.ts";
import type { Intents } from "../../data/queue-types.ts";
import {
  type LocalDb,
  loan,
  reading,
  readingProgress,
} from "../../data/schema.ts";

type Status = "want" | "reading";

/** What adding a book made, which is all that taking it back may remove. */
export type Added = {
  bookId: string;
  title: string;
  /** The book itself came into the library with it. */
  newBook: boolean;
  copyIds: string[];
  files: { id: string; createdAt: number }[];
  /** A loan of a borrowed book; `loanId` once it is known. */
  borrowed?: boolean;
  loanId?: string;
  reading?: { id?: string; status: Status };
};

export const canTakeBack = (added: Added) =>
  added.newBook ||
  added.copyIds.length > 0 ||
  added.files.length > 0 ||
  added.loanId !== undefined ||
  added.reading !== undefined;

const currentReading = (db: LocalDb, userId: string, bookId: string) =>
  db
    .select({ id: reading.id, status: reading.status })
    .from(reading)
    .where(and(eq(reading.userId, userId), eq(reading.bookId, bookId)))
    .orderBy(desc(reading.createdAt), desc(reading.id))
    .get();

/**
 * Fills in the ids of a new book's loan and read-through, which its creation
 * does not answer with, once the copy has them.
 */
export function settle(db: LocalDb, userId: string, added: Added): Added {
  const loanId =
    added.borrowed && !added.loanId
      ? db
          .select({ id: loan.id })
          .from(loan)
          .where(
            and(
              eq(loan.bookId, added.bookId),
              eq(loan.direction, "borrowed"),
              isNull(loan.endedOn),
            ),
          )
          .get()?.id
      : added.loanId;
  const made = added.reading;
  const found =
    made && !made.id ? currentReading(db, userId, added.bookId) : undefined;
  return {
    ...added,
    ...(loanId && { loanId }),
    ...(made && {
      reading: {
        ...made,
        ...(found?.status === made.status && { id: found.id }),
      },
    }),
  };
}

export type TakeBackServer = {
  /** Brings the copy up to date, as far as the server can be reached. */
  refresh(): Promise<unknown>;
  remove(input: Intents["remove"]): void;
  deleteLoan(loanId: string): Promise<unknown>;
  clearReading(
    bookId: string,
    seen: { id: string; status: Status },
  ): Promise<unknown>;
};

/**
 * Removes what an add made and nothing else. "kept" when something of it stays,
 * because somebody has lent, read or borrowed it since; so does a new book
 * that is still there for any other reason.
 */
export async function takeBack(
  db: LocalDb,
  userId: string,
  added: Added,
  server: TakeBackServer,
): Promise<"gone" | "kept"> {
  await server.refresh();
  let kept = false;

  const made = added.reading;
  if (made?.id) {
    const now = db
      .select({ status: reading.status })
      .from(reading)
      .where(eq(reading.id, made.id))
      .get();
    if (now) {
      // A page logged since would go with the read-through.
      const untouched =
        currentReading(db, userId, added.bookId)?.id === made.id &&
        now.status === made.status &&
        !db
          .select({ id: readingProgress.id })
          .from(readingProgress)
          .where(eq(readingProgress.readingId, made.id))
          .get();
      if (untouched) {
        await server.clearReading(added.bookId, {
          id: made.id,
          status: made.status,
        });
      } else kept = true;
    }
  }
  if (added.loanId) {
    const lent = db
      .select({ endedOn: loan.endedOn })
      .from(loan)
      .where(eq(loan.id, added.loanId))
      .get();
    if (lent?.endedOn) kept = true;
    else if (lent) await server.deleteLoan(added.loanId);
  }
  // The server deletes a book with its last loan or status.
  if (made?.id || added.loanId) await server.refresh();

  const book = getBook(db, added.bookId, userId);
  if (!book) return "gone";
  const copies = book.copies.filter(({ id }) => added.copyIds.includes(id));
  const copyIds = copies.filter((copy) => !copy.loan).map(({ id }) => id);
  const files = added.files.filter((made) =>
    book.files.some(
      (file) => file.id === made.id && file.createdAt === made.createdAt,
    ),
  );
  if (copyIds.length < copies.length) kept = true;
  if (copyIds.length + files.length > 0) {
    server.remove({ bookIds: [added.bookId], only: { copyIds, files } });
  }
  if (added.newBook && getBook(db, added.bookId, userId)) kept = true;
  return kept ? "kept" : "gone";
}
