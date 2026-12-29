import { isOverdue, maxLoanNote } from "@hootshelf/core";
import type { InferResponseType } from "hono/client";
import { z } from "zod";
import { ContactName } from "../../contacts/routes.ts";
import { type Api, Refusal, unwrap } from "../api.ts";
import { findPerson } from "../people.ts";
import { placeName } from "../shapes.ts";
import { asks, defineTool } from "../tool.ts";

type Loan = InferResponseType<
  Api["loans"]["returned"]["$get"],
  200
>["items"][number];
type Copy = InferResponseType<
  Api["books"][":id"]["$get"],
  200
>["copies"][number];

const BookId = z
  .uuid()
  .describe("The book's id, from search_library or list_loans");

/** A day of the person's own, which only they know. */
const day = (what: string) =>
  z.iso
    .date()
    .describe(
      `YYYY-MM-DD in the person's own calendar, ${what}. Never guess it; ask`,
    );

function loanLine(loan: Loan, today?: string) {
  const { book, copy } = loan;
  return {
    id: loan.id,
    direction: loan.direction,
    book: { id: book.id, title: book.title, authors: book.authors },
    person: loan.contact.name,
    since: loan.startedOn,
    dueOn: loan.dueOn ?? undefined,
    returnedOn: loan.endedOn ?? undefined,
    overdue: (today && isOverdue(loan, today)) || undefined,
    note: loan.note ?? undefined,
    copy: copy
      ? {
          id: copy.id,
          format: copy.format ?? undefined,
          place: placeName(copy.locationPath),
        }
      : undefined,
  };
}

/** Enough to tell the loans of one book apart. */
const shortLine = (loan: Loan) => ({
  id: loan.id,
  direction: loan.direction,
  person: loan.contact.name,
  since: loan.startedOn,
});

const copyLine = (copy: Copy) => ({
  id: copy.id,
  format: copy.format ?? undefined,
  place: copy.location ? placeName(copy.location.path) : undefined,
  note: copy.note ?? undefined,
});

export const listLoans = defineTool({
  name: "list_loans",
  description:
    "The household's loans, one list at a time: lent (our books that others have now), borrowed (others' books that we have now) or returned (finished loans of both kinds, last returned first). lent and borrowed come newest first; with today, overdue loans come first, the longest overdue first, and are marked overdue.",
  input: z.object({
    list: z.enum(["lent", "borrowed", "returned"]),
    today: z.iso
      .date()
      .optional()
      .describe(
        "The person's own today, YYYY-MM-DD, to find overdue loans in lent and borrowed. Never guess it; leave it out if you do not know it",
      ),
    cursor: z
      .string()
      .optional()
      .describe(
        "nextCursor of the previous answer, with the same other arguments, for the next page",
      ),
    limit: z
      .number()
      .int()
      .min(1)
      .max(50)
      .default(20)
      .describe("How many loans a page holds"),
  }),
  writes: false,
  async run({ api }, { list, today, cursor, limit }) {
    const query = { cursor, limit: String(limit) };
    const page = await unwrap(
      list === "returned"
        ? api.loans.returned.$get({ query })
        : api.loans[list].$get({ query: { ...query, today } }),
    );
    return {
      loans: page.items.map((loan) => loanLine(loan, today)),
      total: page.total,
      nextCursor: page.nextCursor,
    };
  },
});

/** The copy to lend, or the question which one; throws if none can go. */
async function copyToLend(
  api: Api,
  bookId: string,
  copyId: string | undefined,
): Promise<{ copyId: string } | { ask: object }> {
  const book = await unwrap(api.books[":id"].$get({ param: { id: bookId } }));
  const noFreeCopy = (copies: Copy[]) => {
    const lent = copies.flatMap(({ id, loan }) =>
      loan
        ? [{ copyId: id, person: loan.contactName, since: loan.startedOn }]
        : [],
    );
    const who = lent.map((l) => `${l.person} since ${l.since}`).join(", ");
    return new Refusal(
      "no_free_copy",
      `Nothing was changed: ${copies.length > 1 ? "every printed copy" : "the copy"} is lent out, to ${who}.`,
      { lent },
    );
  };
  if (copyId !== undefined) {
    const copy = book.copies.find((c) => c.id === copyId);
    if (!copy) {
      throw new Refusal(
        "unknown_copy",
        "Nothing was changed: this book has no copy with that id. Its copies are listed in copies.",
        { copies: book.copies.map(copyLine) },
      );
    }
    if (copy.loan) throw noFreeCopy([copy]);
    return { copyId };
  }
  if (!book.copies.length) {
    const [borrowed] = (
      await unwrap(api.loans.borrowed.$get({ query: { bookId } }))
    ).items;
    const whose = borrowed
      ? ` The book is borrowed from ${borrowed.contact.name}, so it is not ours to lend.`
      : "";
    throw new Refusal(
      "no_free_copy",
      `Nothing was changed: the household has no printed copy of this book.${whose}`,
    );
  }
  const free = book.copies.filter((copy) => !copy.loan);
  const [first] = free;
  if (!first) throw noFreeCopy(book.copies);
  if (free.length > 1) {
    return {
      ask: asks(
        "which_copy",
        "Several copies are free. Nothing was changed. Ask which one goes and call again with its copyId.",
        { copies: free.map(copyLine) },
      ),
    };
  }
  return { copyId: first.id };
}

export const lendBook = defineTool({
  name: "lend_book",
  description:
    "Records that the household lends a printed copy of a book to someone. A name is matched ignoring case and accents. When the answer is done: false, ask the person which copy or whom they mean.",
  input: z.object({
    bookId: BookId,
    person: ContactName.describe("The name of whom it is lent to"),
    day: day("the day it was lent"),
    dueOn: z.iso
      .date()
      .optional()
      .describe("The day it should be back by, if agreed; not before day"),
    note: z
      .string()
      .trim()
      .max(maxLoanNote)
      .optional()
      .describe("A note on the loan, seen by the whole household"),
    copyId: z
      .uuid()
      .optional()
      .describe("Which copy, from get_book; needed when several are free"),
    newPerson: z
      .boolean()
      .optional()
      .describe("The name is a new person's, to be added"),
  }),
  writes: true,
  async run({ api }, { bookId, person, day, dueOn, note, newPerson, ...rest }) {
    const copy = await copyToLend(api, bookId, rest.copyId);
    if ("ask" in copy) return copy.ask;
    const found = await findPerson(api, person, newPerson);
    if ("ask" in found) return found.ask;
    const loan = await unwrap(
      api.loans.lent.$post({
        json: {
          copyId: copy.copyId,
          contact: found.contact,
          startedOn: day,
          dueOn,
          note,
        },
      }),
    );
    const notes =
      newPerson && "id" in found.contact
        ? [`${loan.contact.name} was known already; nobody was added.`]
        : [];
    return { done: true, loan: loanLine(loan), notes };
  },
});

async function openLoans(api: Api, bookId: string) {
  const query = { bookId, limit: "100" };
  const lent = await unwrap(api.loans.lent.$get({ query }));
  const borrowed = await unwrap(api.loans.borrowed.$get({ query }));
  return [...lent.items, ...borrowed.items];
}

/** The book's finished loans, last returned first. */
async function finishedLoans(api: Api, bookId: string) {
  const query = { bookId, limit: "100" };
  return (await unwrap(api.loans.returned.$get({ query }))).items;
}

async function notOnLoan(api: Api, bookId: string) {
  // The loan lists are empty for a book that does not exist, too.
  await unwrap(api.books[":id"].$get({ param: { id: bookId } }));
  const [last] = await finishedLoans(api, bookId);
  if (!last) {
    return new Refusal(
      "not_on_loan",
      "Nothing was changed: this book is not on loan.",
    );
  }
  const lastLoan = { ...shortLine(last), returnedOn: last.endedOn };
  const way = last.direction === "lent" ? "lent to" : "borrowed from";
  return new Refusal(
    "not_on_loan",
    `Nothing was changed: this book is not on loan. The last loan, ${way} ${lastLoan.person} since ${lastLoan.since}, was returned on ${lastLoan.returnedOn}.`,
    { lastLoan },
  );
}

export const returnBook = defineTool({
  name: "return_book",
  description:
    "Records that a loan of a book has ended: a book the household lent is back, or one it borrowed was given back. When the answer is done: false, ask the person which loan ended.",
  input: z.object({
    bookId: BookId,
    day: day("the day it came back or was given back"),
    loanId: z
      .uuid()
      .optional()
      .describe(
        "Which loan, from list_loans or an earlier answer; needed when the book has several open ones",
      ),
  }),
  writes: true,
  async run({ api }, { bookId, day, loanId }) {
    const open = await openLoans(api, bookId);
    let id = loanId;
    if (id === undefined) {
      const [only] = open;
      if (!only) throw await notOnLoan(api, bookId);
      if (open.length > 1) {
        return asks(
          "which_loan",
          "Several loans of this book are open. Nothing was changed. Ask which one ended and call again with its loanId.",
          { loans: open.map(shortLine) },
        );
      }
      id = only.id;
    } else if (!open.some((loan) => loan.id === id)) {
      const ended = (await finishedLoans(api, bookId)).find((l) => l.id === id);
      if (!ended) {
        throw new Refusal(
          "unknown_loan",
          "Nothing was changed: this book has no loan with that id. Its open loans are listed in loans.",
          { loans: open.map(shortLine) },
        );
      }
      return {
        done: true,
        loan: loanLine(ended),
        notes: [
          `Nothing was changed: that loan was already returned on ${ended.endedOn}. The person can correct the day in the app.`,
        ],
      };
    }
    const loan = await unwrap(
      api.loans[":id"].return.$post({ param: { id }, json: { endedOn: day } }),
    );
    return { done: true, loan: loanLine(loan), notes: [] };
  },
});
