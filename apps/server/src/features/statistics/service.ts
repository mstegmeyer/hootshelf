import * as queries from "@hootshelf/queries";
import { and, eq } from "drizzle-orm";
import { ApiError } from "../../api/errors.ts";
import type { Db } from "../../db/client.ts";
import {
  book,
  genre,
  reading,
  readingGoal,
  readingProgress,
  user,
} from "../../db/schema.ts";
import { coverUrls } from "../books/covers.ts";
import { latestEntry, latestIsAutomatic } from "../reading/share.ts";
import { audiobookOnly, owned } from "../reading/status.ts";

const source: queries.StatisticsSource = {
  person: user,
  book,
  genre,
  reading,
  readingProgress,
  readingGoal,
  owned,
  audiobookOnly: audiobookOnly(book.id),
  latestEntry: { ...latestEntry, automatic: latestIsAutomatic },
  thumbnailUrl: (bookId, coverPath, coverTone) =>
    coverUrls(bookId, coverPath, coverTone).thumbnailUrl,
};

function ofKnownUser<T>(answer: T | null) {
  if (answer === null) throw new ApiError(404, "not_found", "User not found");
  return answer;
}

export const listMembers = (db: Db) => queries.listMembers(db, source);

export const finishedIn = (
  db: Db,
  selection: Parameters<typeof queries.finishedIn>[2],
) => ofKnownUser(queries.finishedIn(db, source, selection));

export const finishedUndated = (db: Db, userId: string | undefined) =>
  ofKnownUser(queries.finishedUndated(db, source, userId));

export const readInMonth = (
  db: Db,
  selection: Parameters<typeof queries.readInMonth>[2],
) => ofKnownUser(queries.readInMonth(db, source, selection));

export const statistics = (
  db: Db,
  userId: string | undefined,
  year: number,
  today: string,
) => ofKnownUser(queries.statistics(db, source, userId, year, today));

/** The signed-in user's yearly reading goal, or null when none is set. */
export function getGoal(db: Db, userId: string, year: number) {
  const row = db
    .select({
      year: readingGoal.year,
      books: readingGoal.books,
      pages: readingGoal.pages,
    })
    .from(readingGoal)
    .where(and(eq(readingGoal.userId, userId), eq(readingGoal.year, year)))
    .get();
  return row ?? null;
}

/** Sets or updates the signed-in user's yearly reading goal. */
export function setGoal(
  db: Db,
  userId: string,
  year: number,
  input: { books: number | null; pages: number | null },
) {
  return db
    .insert(readingGoal)
    .values({ userId, year, books: input.books, pages: input.pages })
    .onConflictDoUpdate({
      target: [readingGoal.userId, readingGoal.year],
      set: { books: input.books, pages: input.pages },
    })
    .returning({
      year: readingGoal.year,
      books: readingGoal.books,
      pages: readingGoal.pages,
    })
    .get();
}

/** Removes the signed-in user's yearly reading goal, if one exists. */
export function deleteGoal(db: Db, userId: string, year: number) {
  db.delete(readingGoal)
    .where(and(eq(readingGoal.userId, userId), eq(readingGoal.year, year)))
    .run();
}
