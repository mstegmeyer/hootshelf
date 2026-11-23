// The Loans screen's lists from the local copy, equal to GET /loans/lent,
// /loans/borrowed and /loans/returned. The rules mirror
// apps/server/src/features/loans/service.ts.

import { and, desc, eq, isNotNull, isNull, type SQL } from "drizzle-orm";
import type { InferResponseType } from "hono/client";
import type { createApi } from "./api.ts";
import { coverUrls } from "./library.ts";
import { loadLocations, pathsOf } from "./locations.ts";
import { book, contact, copy, type LocalDb, loan } from "./schema.ts";

type Api = ReturnType<typeof createApi>;
type LoanPage = InferResponseType<Api["loans"]["lent"]["$get"], 200>;
export type LoanItem = LoanPage["items"][number];
export type LoanList = "lent" | "borrowed" | "returned";

const lists: Record<
  LoanList,
  { where: SQL | undefined; date: typeof loan.startedOn | typeof loan.endedOn }
> = {
  lent: {
    where: and(eq(loan.direction, "lent"), isNull(loan.endedOn)),
    date: loan.startedOn,
  },
  borrowed: {
    where: and(eq(loan.direction, "borrowed"), isNull(loan.endedOn)),
    date: loan.startedOn,
  },
  returned: { where: isNotNull(loan.endedOn), date: loan.endedOn },
};

/**
 * Active lent or borrowed loans, newest first, or finished loans of both
 * directions, most recently returned first; `copyId` keeps one copy's loans.
 */
export function listLoans(
  db: LocalDb,
  list: LoanList,
  query: { copyId?: string } = {},
): Omit<LoanPage, "nextCursor"> {
  const { where, date } = lists[list];
  const rows = db
    .select({
      id: loan.id,
      direction: loan.direction,
      startedOn: loan.startedOn,
      endedOn: loan.endedOn,
      note: loan.note,
      bookId: book.id,
      title: book.title,
      authors: book.authors,
      coverPath: book.coverPath,
      copyId: copy.id,
      format: copy.format,
      locationId: copy.locationId,
      contactId: contact.id,
      contactName: contact.name,
    })
    .from(loan)
    .innerJoin(book, eq(book.id, loan.bookId))
    .innerJoin(contact, eq(contact.id, loan.contactId))
    .leftJoin(copy, eq(copy.id, loan.copyId))
    .where(and(where, query.copyId ? eq(loan.copyId, query.copyId) : undefined))
    .orderBy(desc(date), desc(loan.id))
    .all();
  const paths = pathsOf(loadLocations(db));
  const items = rows.map((row) => ({
    id: row.id,
    direction: row.direction,
    startedOn: row.startedOn,
    endedOn: row.endedOn,
    note: row.note,
    book: {
      id: row.bookId,
      title: row.title,
      authors: row.authors,
      ...coverUrls(row.bookId, row.coverPath),
    },
    copy: row.copyId
      ? {
          id: row.copyId,
          format: row.format,
          locationPath: row.locationId ? (paths.get(row.locationId) ?? []) : [],
        }
      : null,
    contact: { id: row.contactId, name: row.contactName },
  }));
  return { items, total: items.length };
}
