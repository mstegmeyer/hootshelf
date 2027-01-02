// The lists of loans from the local copy, equal to GET /loans/lent,
// /loans/borrowed and /loans/returned. The rules mirror
// apps/server/src/features/loans/service.ts.

import {
  and,
  asc,
  desc,
  eq,
  inArray,
  isNotNull,
  isNull,
  lt,
  notInArray,
  or,
  type SQL,
  sql,
} from "drizzle-orm";
import type { InferResponseType } from "hono/client";
import type { createApi } from "./api.ts";
import { coverUrls } from "./library.ts";
import { loadLocations, pathsOf } from "./locations.ts";
import { book, contact, copy, type LocalDb, loan } from "./schema.ts";

type Api = ReturnType<typeof createApi>;
type LoanPage = InferResponseType<Api["loans"]["lent"]["$get"], 200>;
export type LoanItem = LoanPage["items"][number];
export type LoanList = "lent" | "borrowed" | "returned";

function inList(list: LoanList, kept: readonly string[]): SQL | undefined {
  if (list === "returned") {
    return and(isNotNull(loan.endedOn), notInArray(loan.id, [...kept]));
  }
  return and(
    eq(loan.direction, list),
    or(isNull(loan.endedOn), inArray(loan.id, [...kept])),
  );
}

/** 0 for a loan overdue by `today`, 1 for any other, as on the server. */
const overdueRank = (today = "") =>
  sql<number>`case when ${loan.dueOn} is not null and ${loan.dueOn} < ${today} then 0 else 1 end`;

/**
 * Active lent or borrowed loans, or finished loans of both directions, most
 * recently returned first; `loanId`, `copyId`, `bookId` and `contactId` keep
 * that loan or those of one copy, book or person. With `today`, active loans that are overdue
 * come first, the longest overdue first, and the others follow newest first.
 * The loans in `kept` stay where they were before they were returned.
 */
export function listLoans(
  db: LocalDb,
  list: LoanList,
  query: {
    loanId?: string;
    copyId?: string;
    bookId?: string;
    contactId?: string;
    today?: string;
    kept?: readonly string[];
  } = {},
): Omit<LoanPage, "nextCursor"> {
  const rank = overdueRank(query.today);
  const order =
    list === "returned"
      ? [desc(loan.endedOn), desc(loan.id)]
      : [
          asc(rank),
          sql`case when ${rank} = 0 then ${loan.dueOn} end asc`,
          sql`case when ${rank} = 1 then ${loan.startedOn} end desc`,
          desc(loan.id),
        ];
  const rows = db
    .select({
      id: loan.id,
      direction: loan.direction,
      startedOn: loan.startedOn,
      endedOn: loan.endedOn,
      dueOn: loan.dueOn,
      note: loan.note,
      bookId: book.id,
      title: book.title,
      authors: book.authors,
      coverPath: book.coverPath,
      coverTone: book.coverTone,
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
    .where(
      and(
        inList(list, query.kept ?? []),
        query.loanId ? eq(loan.id, query.loanId) : undefined,
        query.copyId ? eq(loan.copyId, query.copyId) : undefined,
        query.bookId ? eq(loan.bookId, query.bookId) : undefined,
        query.contactId ? eq(loan.contactId, query.contactId) : undefined,
      ),
    )
    .orderBy(...order)
    .all();
  const paths = pathsOf(loadLocations(db));
  const items = rows.map((row) => ({
    id: row.id,
    direction: row.direction,
    startedOn: row.startedOn,
    endedOn: row.endedOn,
    dueOn: row.dueOn,
    note: row.note,
    book: {
      id: row.bookId,
      title: row.title,
      authors: row.authors,
      ...coverUrls(row.bookId, row.coverPath, row.coverTone),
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

/** A loan, open or returned, or undefined once it is deleted. */
export const findLoan = (db: LocalDb, loanId: string): LoanItem | undefined =>
  (["lent", "borrowed", "returned"] as const)
    .flatMap((list) => listLoans(db, list, { loanId }).items)
    .at(0);

/** The lent books that were due back before `today`. */
export const lateBookIds = (db: LocalDb, today: string): Set<string> =>
  new Set(
    db
      .select({ bookId: loan.bookId })
      .from(loan)
      .where(
        and(
          eq(loan.direction, "lent"),
          isNull(loan.endedOn),
          lt(loan.dueOn, today),
        ),
      )
      .all()
      .map(({ bookId }) => bookId),
  );
