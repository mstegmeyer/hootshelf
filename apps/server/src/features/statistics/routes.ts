import { createRoute, z } from "@hono/zod-openapi";
import { errors, json } from "../../api/openapi.ts";
import { createRouter } from "../../api/router.ts";
import { GenreRef } from "../genres/routes.ts";
import { finishedInMonth, listMembers, statistics } from "./service.ts";

const Months = z.array(z.number().int()).length(12).openapi({
  description: "January to December",
});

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
    booksPerYear: z.array(
      z.object({ year: z.number().int(), books: z.number().int() }),
    ),
    undated: z.number().int().openapi({
      description: "Finished reads without a date; in no year",
    }),
    allTime: z.number().int().openapi({ description: "All finished reads" }),
    years: z.array(z.number().int()).openapi({
      description: "Years with finished reads or progress",
    }),
  })
  .openapi("Statistics");

const FinishedRead = z
  .object({
    readingId: z.string(),
    user: z.object({ id: z.string(), name: z.string() }),
    book: z.object({
      id: z.string(),
      title: z.string(),
      authors: z.array(z.string()),
      thumbnailUrl: z.string().nullable(),
    }),
    endedOn: z.iso.date(),
  })
  .openapi("FinishedRead");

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
      summary: "Books finished in a month",
      description:
        "The finished reads behind one month of `booksPerMonth`, newest `endedOn` first. Of one user, or of the whole household when `userId` is missing; there a book read by two people is listed once per reader.",
      request: {
        query: z.object({
          userId: z.string().optional(),
          year: z.coerce.number().int().min(0).max(9999),
          month: z.coerce
            .number()
            .int()
            .min(1)
            .max(12)
            .openapi({ description: "1 (January) to 12 (December)" }),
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
    (c) => {
      const { userId, year, month } = c.req.valid("query");
      return c.json(
        { items: finishedInMonth(c.var.db, userId, year, month) },
        200,
      );
    },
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
  );
