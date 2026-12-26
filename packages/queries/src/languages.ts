import { asc, count, isNotNull } from "drizzle-orm";
import type { Database, TableWith } from "./tables.ts";

export type LanguageSource = {
  book: TableWith<"book", { language: string | null }>;
};

/** The languages that books have, with the number of books in each. */
export function listLanguages(db: Database, { book }: LanguageSource) {
  return db
    .select({ code: book.language, bookCount: count() })
    .from(book)
    .where(isNotNull(book.language))
    .groupBy(book.language)
    .orderBy(asc(book.language))
    .all()
    .map(({ code, bookCount }) => ({ code: code ?? "", bookCount }));
}
