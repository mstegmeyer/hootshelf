import { createRoute, z } from "@hono/zod-openapi";
import { maxGoalBooks, maxGoalPages, readFormats } from "@hootshelf/core";
import { errors, json } from "../../api/openapi.ts";
import { createRouter } from "../../api/router.ts";
import { readingStatuses } from "../../db/schema.ts";
import { GenreRef } from "../genres/routes.ts";
import {
  deleteGoal,
  finishedIn,
  finishedUndated,
  getGoal,
  listMembers,
  readInMonth,
  setGoal,
  statistics,
} from "./service.ts";

const YearParam = z.object({
  year: z.coerce.number().int().min(0).max(9999),
});

const GoalPace = z
  .discriminatedUnion("status", [
    z.object({ status: z.literal("reached") }),
    z.object({ status: z.literal("ahead"), by: z.number().int().min(1) }),
    z.object({ status: z.literal("behind"), by: z.number().int().min(1) }),
    z.object({ status: z.literal("on_track") }),
    z.object({ status: z.literal("missed"), by: z.number().int().min(1) }),
    z.object({ status: z.literal("upcoming") }),
  ])
  .openapi("GoalPace");

const GoalTarget = z
  .object({
    target: z.number().int().min(1),
    current: z.number().int().min(0),
    pace: GoalPace,
  })
  .openapi("GoalTarget");

const GoalProgress = z
  .object({
    books: GoalTarget.nullable(),
    pages: GoalTarget.nullable(),
  })
  .openapi("GoalProgress");

const MemberGoal = GoalProgress.extend({
  user: z.object({ id: z.string(), name: z.string() }),
}).openapi("MemberGoal");

const ReadingGoal = z
  .object({
    year: z.number().int(),
    books: z.number().int().min(1).nullable(),
    pages: z.number().int().min(1).nullable(),
  })
  .openapi("ReadingGoal");

const SetGoalBody = z
  .object({
    books: z.number().int().min(1).max(maxGoalBooks).nullable(),
    pages: z.number().int().min(1).max(maxGoalPages).nullable(),
  })
  .refine((body) => body.books !== null || body.pages !== null, {
    message: "Set a books target, a pages target, or both",
  });

const Months = z.array(z.number().int()).length(12).openapi({
  description: "January to December",
});

const Format = z.enum(readFormats).nullable().openapi({
  description: "How the book was read; null when not specified",
});

const Member = z.object({ id: z.string(), name: z.string() });

const ListedBook = z.object({
  id: z.string(),
  title: z.string(),
  authors: z.array(z.string()),
  thumbnailUrl: z.string().nullable(),
});

const duration = z
  .number()
  .int()
  .nullable()
  .openapi({ description: "Milliseconds; null when not known" });

const ListenedRead = z
  .object({
    readingId: z.string(),
    user: Member,
    book: ListedBook.extend({ narrators: z.array(z.string()), duration }),
    status: z.enum(readingStatuses),
    startedOn: z.string().nullable(),
    endedOn: z.string().nullable(),
    time: z.number().int().min(1).openapi({
      description: "Milliseconds listened in the year",
    }),
  })
  .openapi("ListenedRead");

const Statistics = z
  .object({
    year: z.number().int(),
    booksFinished: z.number().int(),
    pagesRead: z.number().int(),
    pagesPerDay: z.number().int().openapi({
      description: "Over the days of the year that have passed by `today`",
    }),
    timeListened: z.number().int().openapi({
      description: "Milliseconds of audio listened to in the year",
    }),
    timePerDay: z.number().int().openapi({
      description:
        "Milliseconds, over the days of the year that have passed by `today`",
    }),
    listened: z.array(ListenedRead).openapi({
      description:
        "The read-throughs that `timeListened` adds up, finished or not, each with its part of it, most first",
    }),
    notInLibrary: z.number().int().openapi({
      description:
        "Books finished this year that the household owns neither a copy nor a file (e-book or audiobook) of",
    }),
    averageRating: z.number().nullable().openapi({
      description:
        "Mean rating (1–5, to one decimal) of the books finished this year that have one; null when none has",
    }),
    booksPerMonth: Months,
    pagesPerMonth: Months,
    timePerMonth: Months.openapi({ description: "Milliseconds listened" }),
    byGenre: z
      .array(z.object({ genre: GenreRef.nullable(), books: z.number().int() }))
      .openapi({
        description:
          "Books finished this year by genre, most first; those without a genre last",
      }),
    byFormat: z
      .array(
        z.object({
          format: z.enum(readFormats).nullable(),
          books: z.number().int(),
        }),
      )
      .openapi({
        description:
          "Books finished this year by how they were read: print, e-book, audiobook, then not specified (null); without empty ones",
      }),
    booksPerYear: z.array(
      z.object({ year: z.number().int(), books: z.number().int() }),
    ),
    undated: z.number().int().openapi({
      description: "Finished reads without a date; in no year",
    }),
    allTime: z.number().int().openapi({ description: "All finished reads" }),
    years: z.array(z.number().int()).openapi({
      description: "Years with finished reads, progress or a reading goal",
    }),
    goal: GoalProgress.nullable().openapi({
      description:
        "The person's yearly reading goal and progress when `userId` is given; null when unset or in the household view",
    }),
    memberGoals: z.array(MemberGoal).openapi({
      description:
        "In the household view, each member who has set a goal for the year, sorted by name; empty when `userId` is given",
    }),
  })
  .openapi("Statistics");

const FinishedRead = z
  .object({
    readingId: z.string(),
    user: Member,
    book: ListedBook.extend({
      pageCount: z.number().int().nullable(),
      duration,
    }),
    endedOn: z.iso.date(),
    format: Format,
    rating: z.number().int().min(1).max(5).nullable().openapi({
      description: "Stars, 1 to 5; null when not rated",
    }),
  })
  .openapi("FinishedRead");

const UndatedRead = FinishedRead.omit({ endedOn: true }).openapi("UndatedRead");

const MonthlyRead = z
  .object({
    user: Member,
    book: ListedBook,
    format: z.enum(readFormats).nullable().openapi({
      description:
        "How the book was read: what is stored on a finished read, else what its latest progress entry shows; null when not specified or when the month's reads differ",
    }),
    amount: z.number().int().min(1).openapi({
      description: "Pages, or milliseconds listened, in the month",
    }),
  })
  .openapi("MonthlyRead");

const Month = z.coerce
  .number()
  .int()
  .min(1)
  .max(12)
  .openapi({ description: "1 (January) to 12 (December)" });

export const statisticsRoutes = createRouter()
  .openapi(
    createRoute({
      method: "get",
      path: "/",
      tags: ["Statistics"],
      summary: "Reading statistics for a year",
      description:
        "Of one user, or of the whole household when `userId` is missing. In the household a book read by two people counts twice.",
      request: {
        query: z.object({
          userId: z.string().optional(),
          year: z.coerce.number().int().min(0).max(9999),
          today: z.iso.date().openapi({
            description:
              "The client's today, `YYYY-MM-DD`; per-day figures count the days of `year` up to it",
          }),
        }),
      },
      responses: { 200: json(Statistics, "The statistics"), ...errors },
    }),
    (c) => {
      const { userId, year, today } = c.req.valid("query");
      return c.json(statistics(c.var.db, userId, year, today), 200);
    },
  )
  .openapi(
    createRoute({
      method: "get",
      path: "/finished",
      tags: ["Statistics"],
      summary: "Books finished in a year or month",
      description:
        "The finished reads behind one bar of `booksPerMonth`, `booksPerYear`, `byGenre` or `byFormat`, newest `endedOn` first. Of one user, or of the whole household when `userId` is missing; there a book read by two people is listed once per reader.",
      request: {
        query: z.object({
          userId: z.string().optional(),
          year: z.coerce.number().int().min(0).max(9999),
          month: Month.optional().openapi({
            description:
              "1 (January) to 12 (December); the whole year when missing",
          }),
          genreId: z.string().optional().openapi({
            description:
              "Only books of this genre; `none` for those without one",
          }),
          format: z
            .enum([...readFormats, "none"])
            .optional()
            .openapi({
              description:
                "Only reads in this format; `none` for those without one",
            }),
        }),
      },
      responses: {
        200: json(
          z.object({ items: z.array(FinishedRead) }),
          "The finished reads",
        ),
        ...errors,
      },
    }),
    (c) => c.json({ items: finishedIn(c.var.db, c.req.valid("query")) }, 200),
  )
  .openapi(
    createRoute({
      method: "get",
      path: "/finished/undated",
      tags: ["Statistics"],
      summary: "Books finished without a date",
      description:
        "The finished reads that `undated` counts, by title. Of one user, or of the whole household when `userId` is missing.",
      request: { query: z.object({ userId: z.string().optional() }) },
      responses: {
        200: json(
          z.object({ items: z.array(UndatedRead) }),
          "The finished reads",
        ),
        ...errors,
      },
    }),
    (c) =>
      c.json(
        { items: finishedUndated(c.var.db, c.req.valid("query").userId) },
        200,
      ),
  )
  .openapi(
    createRoute({
      method: "get",
      path: "/read",
      tags: ["Statistics"],
      summary: "Books read or listened to in a month",
      description:
        "The books behind one month of `pagesPerMonth` or `timePerMonth`, finished or not, each with its part of it, most first. Of one user, or of the whole household when `userId` is missing; there a book is listed once per reader.",
      request: {
        query: z.object({
          userId: z.string().optional(),
          year: z.coerce.number().int().min(0).max(9999),
          month: Month,
          unit: z.enum(["pages", "time"]),
        }),
      },
      responses: {
        200: json(z.object({ items: z.array(MonthlyRead) }), "The books"),
        ...errors,
      },
    }),
    (c) => c.json({ items: readInMonth(c.var.db, c.req.valid("query")) }, 200),
  )
  .openapi(
    createRoute({
      method: "get",
      path: "/members",
      tags: ["Statistics"],
      summary: "Household members",
      description: "Everyone whose reading can be shown, sorted by name.",
      responses: {
        200: json(
          z.object({
            items: z.array(z.object({ id: z.string(), name: z.string() })),
          }),
          "The members",
        ),
        ...errors,
      },
    }),
    (c) => c.json({ items: listMembers(c.var.db) }, 200),
  )
  .openapi(
    createRoute({
      method: "get",
      path: "/goals/{year}",
      tags: ["Statistics"],
      summary: "The signed-in user's reading goal for a year",
      request: { params: YearParam },
      responses: {
        200: json(
          z.object({ goal: ReadingGoal.nullable() }),
          "The goal, or null when unset",
        ),
        ...errors,
      },
    }),
    (c) => {
      const { year } = c.req.valid("param");
      return c.json({ goal: getGoal(c.var.db, c.var.user.id, year) }, 200);
    },
  )
  .openapi(
    createRoute({
      method: "put",
      path: "/goals/{year}",
      tags: ["Statistics"],
      summary: "Set or change the signed-in user's reading goal for a year",
      description:
        "Sets a target of books, pages, or both. At least one target must be non-null.",
      request: {
        params: YearParam,
        body: json(SetGoalBody, "The goal targets"),
      },
      responses: {
        200: json(ReadingGoal, "The saved goal"),
        ...errors,
      },
    }),
    (c) => {
      const { year } = c.req.valid("param");
      const body = c.req.valid("json");
      return c.json(setGoal(c.var.db, c.var.user.id, year, body), 200);
    },
  )
  .openapi(
    createRoute({
      method: "delete",
      path: "/goals/{year}",
      tags: ["Statistics"],
      summary: "Remove the signed-in user's reading goal for a year",
      request: { params: YearParam },
      responses: {
        204: { description: "Goal removed" },
        ...errors,
      },
    }),
    (c) => {
      const { year } = c.req.valid("param");
      deleteGoal(c.var.db, c.var.user.id, year);
      return c.body(null, 204);
    },
  );
