import { fold, isOverdue, maxLoanNote } from "@hootshelf/core";
import type { InferResponseType } from "hono/client";
import { z } from "zod";
import { ContactName } from "../../contacts/routes.ts";
import { type Api, Refusal, unwrap } from "../api.ts";
import { paging } from "../inputs.ts";
import { findPerson, knownAlready } from "../people.ts";
import { type Copy, copyLine, placeName } from "../shapes.ts";
import { asks, defineTool } from "../tool.ts";

type Loan = InferResponseType<
  Api["loans"]["returned"]["$get"],
  200
>["items"][number];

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

export const listLoans = defineTool({
  name: "list_loans",
  description:
    "The household's loans, one list at a time: lent (our books that others have now), borrowed (others' books that we have now) or returned (finished loans of both kinds, last returned first). lent and borrowed come newest first; with today, overdue loans come first, the longest overdue first, and are marked overdue.",
  input: z.strictObject({
    list: z.enum(["lent", "borrowed", "returned"]),
    today: z.iso
      .date()
      .optional()
      .describe(
        "The person's own today, YYYY-MM-DD, to find overdue loans in lent and borrowed. Never guess it; leave it out if you do not know it",
      ),
    ...paging("loans"),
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
  const free = book.copies.filter((copy) => !copy.loan);
  const lentOut = (copies: Copy[]) => {
    const lent = copies.flatMap(({ id, loan }) =>
      loan
        ? [{ copyId: id, person: loan.contactName, since: loan.startedOn }]
        : [],
    );
    const who = lent
      .map((l) => `${JSON.stringify(l.person)} since ${l.since}`)
      .join(", ");
    const told = `Nothing was changed: ${copies.length > 1 ? "every printed copy" : "the copy"} is lent out, to ${who}.`;
    if (!free.length) return new Refusal("no_free_copy", told, { lent });
    return new Refusal(
      "copy_lent",
      `${told} If that is the loan you were to record, nothing is to be done. Otherwise one of the free copies (in copies) can go: ask the person which one, and call again with its id as copyId.`,
      { lent, copies: free.map(copyLine) },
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
    if (copy.loan) throw lentOut([copy]);
    return { copyId };
  }
  if (!book.copies.length) {
    const [borrowed] = (
      await unwrap(api.loans.borrowed.$get({ query: { bookId } }))
    ).items;
    const whose = borrowed
      ? ` The book is borrowed from ${JSON.stringify(borrowed.contact.name)}, so it is not ours to lend.`
      : "";
    throw new Refusal(
      "no_free_copy",
      `Nothing was changed: the household has no printed copy of this book.${whose}`,
    );
  }
  const [first] = free;
  if (!first) throw lentOut(book.copies);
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
  input: z.strictObject({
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
        ? [knownAlready(loan.contact.name)]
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

const alreadyReturned = (loan: Loan) =>
  `Nothing was changed: that loan was already returned on ${loan.endedOn}. The person can correct the day in the app.`;

/** The answer when no open loan `fits`, naming a finished one that does. */
function noLoanFits(
  open: Loan[],
  finished: Loan[],
  fits: (loan: Loan) => boolean,
) {
  const fitting = finished.find(fits);
  const last = fitting ?? (open.length ? undefined : finished[0]);
  const lastLoan = last && { ...shortLine(last), returnedOn: last.endedOn };
  const told = last
    ? ` The last loan${fitting ? " that fits" : ""}, ${last.direction === "lent" ? "lent to" : "borrowed from"} ${JSON.stringify(last.contact.name)} since ${last.startedOn}, was returned on ${last.endedOn}.`
    : "";
  if (!open.length) {
    throw new Refusal(
      "not_on_loan",
      `Nothing was changed: this book is not on loan.${told}`,
      { lastLoan },
    );
  }
  return asks(
    "no_loan_fits",
    `No open loan of this book fits the arguments given. Nothing was changed.${told}${fitting ? " If that is the one meant, nothing is to be done." : ""} The open loans are in loans. Only if the person says that one of them ended, call again with its direction, person and id as loanId.`,
    { loans: open.map(shortLine), lastLoan },
  );
}

export const returnBook = defineTool({
  name: "return_book",
  description:
    "Records that a loan of a book has ended: a book the household lent is back (direction lent), or one it borrowed was given back (direction borrowed). Only an open loan that fits the direction, and the person and loanId if given, is ended. When the answer is done: false, nothing was changed; do what it says.",
  input: z.strictObject({
    bookId: BookId,
    direction: z
      .enum(["lent", "borrowed"])
      .describe(
        'lent: a book of ours came back ("Anna gave it back"); borrowed: we gave back a book of someone else\'s ("I gave it back to Anna")',
      ),
    person: ContactName.optional().describe(
      "Who had the book, or whose it is. Always give it when the person named someone. A name is matched ignoring case and accents",
    ),
    day: day("the day it came back or was given back"),
    loanId: z
      .uuid()
      .optional()
      .describe(
        "Which loan, from list_loans or an earlier answer; needed when several open ones fit",
      ),
  }),
  writes: true,
  async run({ api }, { bookId, direction, person, day, loanId }) {
    const fits = (loan: Loan) =>
      loan.direction === direction &&
      (person === undefined || fold(loan.contact.name) === fold(person)) &&
      (loanId === undefined || loan.id === loanId);
    const open = await openLoans(api, bookId);
    const fitting = open.filter(fits);
    if (fitting.length > 1) {
      return asks(
        "which_loan",
        "Several open loans of this book fit. Nothing was changed. Ask which one ended and call again with its loanId.",
        { loans: fitting.map(shortLine) },
      );
    }
    const [loan] = fitting;
    if (!loan) {
      // The loan lists are empty for a book that does not exist, too.
      await unwrap(api.books[":id"].$get({ param: { id: bookId } }));
      const finished = await finishedLoans(api, bookId);
      const byId = [...open, ...finished].find((l) => l.id === loanId);
      if (loanId !== undefined && !byId) {
        throw new Refusal(
          "unknown_loan",
          "Nothing was changed: this book has no loan with that id. Its open loans are listed in loans.",
          { loans: open.map(shortLine) },
        );
      }
      if (!byId || !fits(byId)) return noLoanFits(open, finished, fits);
      return {
        done: true,
        loan: loanLine(byId),
        notes: [alreadyReturned(byId)],
      };
    }
    const ended = await unwrap(
      api.loans[":id"].return.$post({
        param: { id: loan.id },
        json: { endedOn: day },
      }),
    );
    return {
      done: true,
      loan: loanLine(ended),
      // The app may have returned it since it was found open.
      notes: ended.endedOn === day ? [] : [alreadyReturned(ended)],
    };
  },
});
