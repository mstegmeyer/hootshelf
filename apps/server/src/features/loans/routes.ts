import { createRoute, z } from "@hono/zod-openapi";
import { maxLoanNote } from "@hootshelf/core";
import { errors, json } from "../../api/openapi.ts";
import { PaginationQuery, page } from "../../api/pagination.ts";
import { createRouter } from "../../api/router.ts";
import { bookFormats, loanDirections } from "../../db/schema.ts";
import { ContactInput } from "../contacts/routes.ts";
import {
  borrowBook,
  deleteLoan,
  getLoan,
  type LoanList,
  lendCopy,
  listLoans,
  returnLoan,
  updateLoan,
} from "./service.ts";

const Day = z.iso.date().openapi({ description: "YYYY-MM-DD" });
const Note = z
  .string()
  .trim()
  .max(maxLoanNote)
  .transform((value) => value || null)
  .nullable()
  .optional();

const Loan = z
  .object({
    id: z.string(),
    direction: z.enum(loanDirections),
    startedOn: z.string(),
    endedOn: z.string().nullable(),
    dueOn: z.string().nullable().openapi({
      description:
        "The day the book should be back by; an open loan is overdue once the client's day is past it",
    }),
    note: z.string().nullable(),
    book: z.object({
      id: z.string(),
      title: z.string(),
      authors: z.array(z.string()),
      coverUrl: z.string().nullable(),
      thumbnailUrl: z.string().nullable(),
    }),
    copy: z
      .object({
        id: z.string(),
        format: z.enum(bookFormats).nullable(),
        locationPath: z.array(z.string()).openapi({
          description: "Where the copy goes back to; empty if not placed",
        }),
      })
      .nullable()
      .openapi({
        description:
          "The copy we lent; null for borrowed books and for history whose copy was removed",
      }),
    contact: z.object({ id: z.string(), name: z.string() }),
  })
  .openapi("Loan");

const LoanPage = page(Loan);

const DueOn = Day.nullable().optional().openapi({
  description:
    "The day the book should be back by, not before `startedOn` (400 `due_before_start`); null for none",
});

const NewLoan = z.object({
  contact: ContactInput,
  startedOn: Day,
  dueOn: DueOn,
  note: Note,
});

const LoanParams = z.object({ id: z.string() });

const LoansQuery = PaginationQuery.extend({
  copyId: z.string().optional().openapi({
    description: "Only loans of this copy",
  }),
  bookId: z.string().optional().openapi({
    description: "Only loans of this book",
  }),
  contactId: z.string().optional().openapi({
    description: "Only loans to or from this person",
  }),
});

const ActiveLoansQuery = LoansQuery.extend({
  today: Day.optional().openapi({
    description:
      "The client's today, `YYYY-MM-DD`; overdue loans then come first",
  }),
});

const listRoute = <Q extends typeof LoansQuery>(
  list: LoanList,
  query: Q,
  summary: string,
  description: string,
) =>
  createRoute({
    method: "get",
    path: `/${list}`,
    tags: ["Loans"],
    summary,
    description,
    request: {
      query,
    },
    responses: { 200: json(LoanPage, "A page of loans"), ...errors },
  });

export const loansRoutes = createRouter()
  .openapi(
    listRoute(
      "lent",
      ActiveLoansQuery,
      "Books lent out",
      "Active loans of our copies, most recent first. With `today`, loans whose due day lies before it come first, the longest overdue first. Later pages keep the first page's `today`, whatever a later request sends.",
    ),
    (c) => c.json(listLoans(c.var.db, "lent", c.req.valid("query")), 200),
  )
  .openapi(
    listRoute(
      "borrowed",
      ActiveLoansQuery,
      "Borrowed books",
      "Active loans of books others lent us, most recent first. With `today`, loans whose due day lies before it come first, the longest overdue first. Later pages keep the first page's `today`, whatever a later request sends.",
    ),
    (c) => c.json(listLoans(c.var.db, "borrowed", c.req.valid("query")), 200),
  )
  .openapi(
    listRoute(
      "returned",
      LoansQuery,
      "Loan history",
      "Finished loans of both directions, most recently returned first.",
    ),
    (c) => c.json(listLoans(c.var.db, "returned", c.req.valid("query")), 200),
  )
  .openapi(
    createRoute({
      method: "post",
      path: "/lent",
      tags: ["Loans"],
      summary: "Lend a copy",
      description:
        "Refused with 409 `copy_lent` while the copy is lent out, and with 400 `due_before_start` for a due day before the start. Pass `contact.name` to add a new person; a name someone has, ignoring case and accents, means them. `id` names the new loan, by the rules for sending a change again: when a loan of this copy already has it, the request answers with that loan.",
      request: {
        body: {
          required: true,
          content: {
            "application/json": {
              schema: NewLoan.extend({
                copyId: z.string(),
                id: z.uuid().optional(),
              }),
            },
          },
        },
      },
      responses: { 201: json(Loan, "The new loan"), ...errors },
    }),
    (c) => {
      const { copyId, ...input } = c.req.valid("json");
      const id = lendCopy(c.var.db, copyId, input);
      return c.json(getLoan(c.var.db, id), 201);
    },
  )
  .openapi(
    createRoute({
      method: "post",
      path: "/borrowed",
      tags: ["Loans"],
      summary: "Record a borrowed book",
      description:
        "Someone lent us a book. It has no copy, so it does not appear in the library. A due day before the start gives 400 `due_before_start`. Pass `contact.name` to add a new person; a name someone has, ignoring case and accents, means them. `id` names the new loan, by the rules for sending a change again: when a borrowed loan of this book already has it, the request answers with that loan.",
      request: {
        body: {
          required: true,
          content: {
            "application/json": {
              schema: NewLoan.extend({
                bookId: z.string(),
                id: z.uuid().optional(),
              }),
            },
          },
        },
      },
      responses: { 201: json(Loan, "The new loan"), ...errors },
    }),
    (c) => {
      const { bookId, ...input } = c.req.valid("json");
      const id = borrowBook(c.var.db, bookId, input);
      return c.json(getLoan(c.var.db, id), 201);
    },
  )
  .openapi(
    createRoute({
      method: "post",
      path: "/{id}/return",
      tags: ["Loans"],
      summary: "Mark a loan returned",
      description:
        "A loan that was already returned keeps its return date; the request changes nothing. A date before the loan's start gives 400 `ends_before_start`.",
      request: {
        params: LoanParams,
        body: {
          required: true,
          content: {
            "application/json": { schema: z.object({ endedOn: Day }) },
          },
        },
      },
      responses: { 200: json(Loan, "The finished loan"), ...errors },
    }),
    (c) => {
      const { id } = c.req.valid("param");
      returnLoan(c.var.db, id, c.req.valid("json").endedOn);
      return c.json(getLoan(c.var.db, id), 200);
    },
  )
  .openapi(
    createRoute({
      method: "patch",
      path: "/{id}",
      tags: ["Loans"],
      summary: "Correct a loan",
      description:
        "Changes the person, dates, due day or note. A return date before the start gives 400 `ends_before_start`, a due day before the start 400 `due_before_start`; `dueOn` null takes the due day away. `endedOn` null reopens a loan marked returned by mistake; a lent loan whose copy is lent out again meanwhile is refused with 409 `copy_lent`, and one whose copy was removed with 409 `conflict`.",
      request: {
        params: LoanParams,
        body: {
          required: true,
          content: {
            "application/json": {
              schema: z.object({
                contact: ContactInput.optional(),
                startedOn: Day.optional(),
                endedOn: Day.nullable().optional(),
                dueOn: DueOn,
                note: Note,
              }),
            },
          },
        },
      },
      responses: { 200: json(Loan, "The corrected loan"), ...errors },
    }),
    (c) => {
      const { id } = c.req.valid("param");
      updateLoan(c.var.db, id, c.req.valid("json"));
      return c.json(getLoan(c.var.db, id), 200);
    },
  )
  .openapi(
    createRoute({
      method: "delete",
      path: "/{id}",
      tags: ["Loans"],
      summary: "Delete a loan",
      description:
        "Removes the record. A book that nothing refers to any more is deleted with it; `bookKept` tells which happened.",
      request: { params: LoanParams },
      responses: {
        200: json(z.object({ bookKept: z.boolean() }), "Deleted"),
        ...errors,
      },
    }),
    async (c) =>
      c.json(
        await deleteLoan(
          c.var.db,
          c.var.paths,
          c.var.clock,
          c.req.valid("param").id,
        ),
        200,
      ),
  );
