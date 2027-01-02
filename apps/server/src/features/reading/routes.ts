import { createRoute, z } from "@hono/zod-openapi";
import {
  maxDuration,
  maxPages,
  maxReviewNote,
  readFormats,
} from "@hootshelf/core";
import { errors, json, TimeZone } from "../../api/openapi.ts";
import { PaginationQuery, page } from "../../api/pagination.ts";
import { createRouter } from "../../api/router.ts";
import { readingStatuses } from "../../db/schema.ts";
import {
  activityKinds,
  householdReading,
  listHouseholdActivity,
  listHouseholdCurrent,
} from "./household.ts";
import {
  listAbandoned,
  listCurrent,
  listFinished,
  listWanted,
} from "./lists.ts";
import { nextBooks } from "./next.ts";
import { listPositions, readPosition, savePosition } from "./positions.ts";
import { addProgress, deleteProgress } from "./progress.ts";
import {
  clearStatus,
  finish,
  getMyReading,
  reopen,
  setReview,
  setStartDate,
  setStatus,
} from "./status.ts";
import { setWantPlace } from "./want-place.ts";

const IsoDate = z.iso.date().openapi({ description: "`YYYY-MM-DD`" });
const PageCount = z.number().int().min(1).max(maxPages).optional().openapi({
  description: "Saved on the book when it has no page count yet",
});

const Duration = z.number().int().min(1).max(maxDuration).optional().openapi({
  description: "Saved on the book when it has no duration yet, in milliseconds",
});

const Status = z.enum(readingStatuses);

const CurrentSeen = z
  .object({ id: z.string(), status: Status })
  .nullable()
  .optional()
  .openapi({
    description:
      "The current read-through the client saw when the user made the change; null for none",
  });

const Rating = z.number().int().min(1).max(5).nullable().openapi({
  description: "Stars, 1 to 5; null for none",
});

const Note = z
  .string()
  .nullable()
  .openapi({
    description: `What the reader wrote about the book, at most ${maxReviewNote} characters, visible to the whole household; null for none`,
  });

const ReadThrough = z.object({
  id: z.string(),
  status: Status,
  startedOn: z.string().nullable(),
  endedOn: z.string().nullable().openapi({
    description: "Finished or abandoned on; null when not known",
  }),
  rating: Rating,
  note: Note,
});

const Format = z.enum(readFormats).nullable().openapi({
  description: "How the book was read; null when not specified",
});

const MyReadThrough = ReadThrough.extend({ format: Format });

const ProgressEntry = z
  .object({
    id: z.string(),
    date: z.string(),
    page: z.number().int().nullable(),
    time: z.number().int().nullable().openapi({
      description: "In milliseconds; an entry holds a page or a time",
    }),
  })
  .openapi("ProgressEntry");

const MyReading = z
  .object({
    current: MyReadThrough.extend({
      createdAt: z.number().int(),
      page: z.number().int().nullable().openapi({
        description: "The page of the latest progress entry",
      }),
      time: z.number().int().nullable().openapi({
        description:
          "The time into the audio of the latest progress entry, in milliseconds",
      }),
      entries: z.array(ProgressEntry).openapi({
        description:
          "The read-through's progress entries, latest first, as `page` and `time` pick the latest",
      }),
    }).nullable(),
    earlier: z.array(MyReadThrough).openapi({
      description: "Earlier (finished) read-throughs, newest first",
    }),
    onWishlist: z.boolean().openapi({
      description:
        "The user wants to read the book and the household has no copy or file (e-book or audiobook) of it and has not borrowed it",
    }),
    borrowedFrom: z.string().nullable().openapi({
      description:
        "Who the household has the book on a borrowed loan from now, if anyone",
    }),
  })
  .openapi("MyReading");

const HouseholdReading = z
  .object({
    user: z.object({ id: z.string(), name: z.string() }),
    status: Status,
    startedOn: z.string().nullable(),
    endedOn: z.string().nullable(),
    rating: Rating,
    note: Note,
  })
  .openapi("HouseholdReading");

const HouseholdBook = z.object({
  id: z.string(),
  title: z.string(),
  authors: z.array(z.string()),
  thumbnailUrl: z.string().nullable(),
});

const HouseholdActivityEvent = z
  .object({
    id: z.string(),
    kind: z.enum(activityKinds),
    day: z.string().openapi({
      description:
        "`YYYY-MM-DD` in the reader's calendar for reading events, or UTC date for `added`",
    }),
    at: z.number().int().nullable().openapi({
      description:
        "Timestamp in milliseconds for `added` events so the client can show its own day; null for reading events",
    }),
    own: z.boolean().openapi({
      description: "True when the event belongs to the signed-in user",
    }),
    user: z.object({ id: z.string(), name: z.string() }),
    book: HouseholdBook,
    books: z.array(HouseholdBook).openapi({
      description:
        "For `added` events, up to 4 books added by this user on this day (newest first); for other kinds, the single book",
    }),
    bookCount: z.number().int().min(1).openapi({
      description:
        "How many books this event covers (1 for reading events, or the total added by this user on this day)",
    }),
    rating: Rating.openapi({
      description:
        "Stars (1 to 5) on a `finished` or `abandoned` read-through; null otherwise",
    }),
    note: Note.openapi({
      description:
        "Review note on a `finished` or `abandoned` read-through; null otherwise",
    }),
  })
  .openapi("HouseholdActivityEvent");

const HouseholdActivityPage = page(HouseholdActivityEvent);

const HouseholdCurrentItem = z
  .object({
    id: z.string(),
    startedOn: z.string().nullable(),
    user: z.object({ id: z.string(), name: z.string() }),
    book: HouseholdBook,
  })
  .openapi("HouseholdCurrentItem");

const ReadingItem = ReadThrough.extend({
  page: z.number().int().nullable(),
  time: z.number().int().nullable().openapi({
    description:
      "The time into the audio of the latest progress entry, in milliseconds",
  }),
  inLibrary: z.boolean().openapi({
    description: "The household owns a copy or a file (e-book or audiobook)",
  }),
  borrowedFrom: z.string().nullable().openapi({
    description:
      "Who the household has the book on a borrowed loan from now, if anyone",
  }),
  book: z.object({
    id: z.string(),
    title: z.string(),
    authors: z.array(z.string()),
    pageCount: z.number().int().nullable(),
    duration: z.number().int().nullable(),
    coverUrl: z.string().nullable(),
    thumbnailUrl: z.string().nullable(),
    audiobookFileId: z.string().nullable().openapi({
      description: "The book's audiobook, if it has one",
    }),
    epubFileId: z.string().nullable().openapi({
      description:
        "The book's readable (non-protected) EPUB file, if it has one",
    }),
    audiobookOnly: z.boolean().openapi({
      description:
        "The audiobook is all the household has of the book: no copy and no e-book",
    }),
  }),
}).openapi("ReadingItem");

const ReadingPage = page(ReadingItem);

const NextBook = z
  .object({
    bookId: z.string(),
    title: z.string(),
    authors: z.array(z.string()),
    why: z.enum(["series", "want"]).openapi({
      description:
        "`series`: the next volume of the same series; `want`: on the user's list of books to read",
    }),
    position: z.number().nullable().openapi({
      description: "The book's number in its own series; null for none",
    }),
    wanted: z.boolean().openapi({
      description:
        "The book is on the user's list of books to read, which the next volume can be too",
    }),
    locationPath: z.array(z.string()).openapi({
      description:
        "Where the first available copy is; empty if it is in no location or no copy is at home",
    }),
    ebook: z.boolean(),
    audiobook: z.boolean(),
    borrowed: z.boolean().openapi({
      description: "The household has the book on a borrowed loan now",
    }),
    coverUrl: z.string().nullable(),
    thumbnailUrl: z.string().nullable(),
  })
  .openapi("NextBook");

const BookParams = z.object({ bookId: z.string() });

const Position = z
  .object({
    fileId: z.string(),
    bookId: z.string(),
    locator: z.string().openapi({
      description:
        "The reader's own description of the place, returned as sent",
    }),
    fraction: z.number().openapi({ description: "Of the whole book, 0 to 1" }),
    reachedAt: z.number().int().openapi({
      description: "When the device reached it, in milliseconds",
    }),
    revision: z.number().int().openapi({
      description:
        "Goes up with every change of a position; the highest one seen is the next `since`",
    }),
  })
  .openapi("ReadingPosition");

const PositionPage = page(Position).extend({
  serverTime: z.number().int().openapi({
    description:
      "The server's now, in milliseconds, for a device to tell how far its own clock is off",
  }),
  startId: z.string().openapi({
    description:
      "Another one after every start of the server, which may have been on a restored backup",
  }),
});

const PositionQuery = PaginationQuery.extend({
  since: z.coerce.number().int().min(0).optional().openapi({
    description:
      "Only the positions whose `revision` is higher, oldest change first",
  }),
});

// Readium's locators carry text from around the place.
const maxLocatorLength = 65_536;

const PositionInput = z.object({
  locator: z.string().min(1).max(maxLocatorLength),
  fraction: z.number().min(0).max(1),
  reachedAt: z.number().int().min(0),
});

const jsonBody = <T extends z.ZodType>(schema: T) => ({
  body: { required: true, content: { "application/json": { schema } } },
});

export const readingRoutes = createRouter()
  .openapi(
    createRoute({
      method: "get",
      path: "/current",
      tags: ["Reading"],
      summary: "Books the signed-in user is reading",
      responses: {
        200: json(z.object({ items: z.array(ReadingItem) }), "Newest first"),
        ...errors,
      },
    }),
    (c) => c.json({ items: listCurrent(c.var.db, c.var.user.id) }, 200),
  )
  .openapi(
    createRoute({
      method: "get",
      path: "/want",
      tags: ["Reading"],
      summary: "Books the signed-in user wants to read",
      description:
        "`within`: the household owns a copy or a file (e-book or audiobook) or has borrowed the book. `wishlist`: everything else. Both follow one order, the one `want-place` changes.",
      request: {
        query: PaginationQuery.extend({
          reach: z.enum(["within", "wishlist"]),
        }),
      },
      responses: {
        200: json(ReadingPage, "In the user's order, newly wanted ones first"),
        ...errors,
      },
    }),
    (c) => {
      const { reach, ...query } = c.req.valid("query");
      return c.json(listWanted(c.var.db, c.var.user.id, reach, query), 200);
    },
  )
  .openapi(
    createRoute({
      method: "get",
      path: "/finished",
      tags: ["Reading"],
      summary: "Books the signed-in user finished",
      description:
        "Every finished read-through of a year, or the undated ones.",
      request: {
        query: PaginationQuery.extend({
          year: z.union([
            z.literal("undated"),
            z.coerce.number().int().min(0).max(9999),
          ]),
        }),
      },
      responses: {
        200: json(ReadingPage, "Latest finish date first"),
        ...errors,
      },
    }),
    (c) => {
      const { year, ...query } = c.req.valid("query");
      return c.json(listFinished(c.var.db, c.var.user.id, year, query), 200);
    },
  )
  .openapi(
    createRoute({
      method: "get",
      path: "/abandoned",
      tags: ["Reading"],
      summary: "Books the signed-in user abandoned",
      request: { query: PaginationQuery },
      responses: {
        200: json(ReadingPage, "Most recently abandoned first"),
        ...errors,
      },
    }),
    (c) =>
      c.json(listAbandoned(c.var.db, c.var.user.id, c.req.valid("query")), 200),
  )
  .openapi(
    createRoute({
      method: "get",
      path: "/books/{bookId}",
      tags: ["Reading"],
      summary: "The signed-in user's reading of a book",
      request: { params: BookParams },
      responses: { 200: json(MyReading, "Current and earlier"), ...errors },
    }),
    (c) => {
      const { bookId } = c.req.valid("param");
      return c.json(getMyReading(c.var.db, c.var.user.id, bookId), 200);
    },
  )
  .openapi(
    createRoute({
      method: "put",
      path: "/books/{bookId}",
      tags: ["Reading"],
      summary: "Set the reading status",
      description:
        "Starting to read sets the start date to `date` if it is empty; abandoning records `date`. On a finished book, `want` and `reading` start a new read-through and `abandoned` is refused with 409 `already_finished`. Between `want`, `reading` and `abandoned` a read-through keeps its rating and note, which no answer shows until it is finished or abandoned; `want` on an abandoned book starts a new one. Use `finish` to mark a book as read. Follows the rules for sending a change again: `id` names the read-through if this creates one, and with `ifCurrent` the change is already applied when that read-through is current and has `status`. A day later than the UTC date plus one day (what the earliest time zone has reached) is refused with 400 `day_in_future`. A `date` is not checked for `want`.",
      request: {
        params: BookParams,
        ...jsonBody(
          z.object({
            status: z.enum(["want", "reading", "abandoned"]),
            date: IsoDate.openapi({
              description: "The reader's today, `YYYY-MM-DD`",
            }),
            id: z.uuid().optional(),
            ifCurrent: CurrentSeen,
          }),
        ),
      },
      responses: { 200: json(MyReading, "The new state"), ...errors },
    }),
    (c) => {
      const { bookId } = c.req.valid("param");
      const { id } = c.var.user;
      const { status, date, ...replay } = c.req.valid("json");
      setStatus(c.var.db, c.var.clock, id, bookId, status, date, replay);
      return c.json(getMyReading(c.var.db, id, bookId), 200);
    },
  )
  .openapi(
    createRoute({
      method: "delete",
      path: "/books/{bookId}",
      tags: ["Reading"],
      summary: "Clear the reading status",
      description:
        "Removes the current read-through with its progress; an earlier one becomes current again. Deletes the book when nothing else refers to it; `bookKept` tells which happened. `readingId` and `status` name the current read-through the client saw, and another one, or another status of it, gives 409 `reading_changed`.",
      request: {
        params: BookParams,
        query: z.object({
          readingId: z.string().optional(),
          status: Status.optional(),
        }),
      },
      responses: {
        200: json(z.object({ bookKept: z.boolean() }), "Cleared"),
        ...errors,
      },
    }),
    async (c) => {
      const { bookId } = c.req.valid("param");
      const { db, paths, user } = c.var;
      return c.json(
        await clearStatus(
          db,
          paths,
          c.var.clock,
          user.id,
          bookId,
          c.req.valid("query"),
        ),
        200,
      );
    },
  )
  .openapi(
    createRoute({
      method: "post",
      path: "/books/{bookId}/progress",
      tags: ["Reading"],
      summary: "Record the page or time reached",
      description:
        "Without `readingId` only while the status is `reading`, otherwise 409 `not_reading`. `readingId` adds the entry to that read-through whatever its status; when it is not one of the user's for this book (any more), the request is refused with 409 `reading_changed`. `id` names the entry, by the rules for sending a change again. With `automatic` the entry is the day's entry the app logs while reading: sending its `id` again raises its page, and the request changes nothing unless `page` or `time` is further into the book than every entry of the read-through (compared by value within a unit, by share of the book across units) and none of its entries is dated after the entry's date. Exactly one of `page` and `time` is sent; a `time` needs the book's duration or `duration`, 400 `no_duration` otherwise. An entry past the book's end gives 400 `beyond_last_page` or `beyond_end`. Without `automatic`, a `page` equal to the book's page count on the current read-through while it is `reading` finishes the book on `date`, as `finish` does, with this entry as its final one (which `reopen` deletes); a `date` before the start date is then refused with 400 `ends_before_start`. A day later than the UTC date plus one day (what the earliest time zone has reached) is refused with 400 `day_in_future`.",
      request: {
        params: BookParams,
        ...jsonBody(
          z
            .object({
              date: IsoDate,
              page: z.number().int().min(0).max(maxPages).optional(),
              time: z.number().int().min(0).max(maxDuration).optional(),
              pageCount: PageCount,
              duration: Duration,
              id: z.uuid().optional(),
              readingId: z.string().optional(),
              automatic: z.boolean().optional(),
            })
            .refine(
              (body) => (body.page === undefined) !== (body.time === undefined),
              {
                message: "Send either page or time",
              },
            ),
        ),
      },
      responses: { 200: json(MyReading, "The new state"), ...errors },
    }),
    (c) => {
      const { bookId } = c.req.valid("param");
      const { id } = c.var.user;
      addProgress(c.var.db, c.var.clock, id, bookId, c.req.valid("json"));
      return c.json(getMyReading(c.var.db, id, bookId), 200);
    },
  )
  .openapi(
    createRoute({
      method: "delete",
      path: "/books/{bookId}/progress/{id}",
      tags: ["Reading"],
      summary: "Delete a progress entry",
      description:
        "One of the signed-in user's entries of the book, of any read-through; correcting an entry is deleting it and recording the right one. The read-through's `page` and `time` then follow the entries left. Deleting the final entry of the current read-through while it is `read` (dated its finish date, on the last page or at the end of the audio) gives it `reading` again, without its finish date; its rating and note stay, which no answer shows until it is finished or abandoned again. An entry that is not one of the user's for this book, or that is gone, is 404 `not_found`: by the rules for sending a change again, a client that sends the deletion twice takes that as done.",
      request: { params: BookParams.extend({ id: z.string() }) },
      responses: { 200: json(MyReading, "The new state"), ...errors },
    }),
    (c) => {
      const { bookId, id: progressId } = c.req.valid("param");
      const { id } = c.var.user;
      deleteProgress(c.var.db, id, bookId, progressId);
      return c.json(getMyReading(c.var.db, id, bookId), 200);
    },
  )
  .openapi(
    createRoute({
      method: "post",
      path: "/books/{bookId}/finish",
      tags: ["Reading"],
      summary: "Mark the book as read",
      description:
        "`date` null means the user does not remember. On a book already read this changes the finish date. With a date and a page count or a duration the read-through gets a final progress entry at the end of the book, on the last page or at the end of the audio, in the unit of its latest entry. A read-through that was not read yet and has no `format` gets the one its latest progress entry shows, else the only form the household has; the last page sent to `progress` does the same. Follows the rules for sending a change again: `id` names the read-through if this creates one, and with `ifCurrent` the change is already applied when that read-through is current and read on `date`. A day later than the UTC date plus one day (what the earliest time zone has reached) is refused with 400 `day_in_future`.",
      request: {
        params: BookParams,
        ...jsonBody(
          z.object({
            date: IsoDate.nullable(),
            pageCount: PageCount,
            duration: Duration,
            id: z.uuid().optional(),
            ifCurrent: CurrentSeen,
          }),
        ),
      },
      responses: { 200: json(MyReading, "The new state"), ...errors },
    }),
    (c) => {
      const { bookId } = c.req.valid("param");
      const { id } = c.var.user;
      finish(c.var.db, c.var.clock, id, bookId, c.req.valid("json"));
      return c.json(getMyReading(c.var.db, id, bookId), 200);
    },
  )
  .openapi(
    createRoute({
      method: "post",
      path: "/books/{bookId}/reopen",
      tags: ["Reading"],
      summary: "Undo marking the book as read",
      description:
        "Gives the current read-through `status` again in place of `read`, forgets its finish date and deletes the final progress entry that `finish` added (dated the finish date, on the last page or at the end of the audio); earlier entries stay. Back on `reading` it keeps its rating and note, which no answer shows until it is finished or abandoned again; back on `want` it forgets them and its `format`. Only while the current read-through is read, otherwise 409 `not_finished`. Follows the rules for sending a change again: with `ifCurrent` the change is already applied when that read-through is current and has `status`.",
      request: {
        params: BookParams,
        ...jsonBody(
          z.object({
            status: z.enum(["want", "reading"]),
            ifCurrent: CurrentSeen,
          }),
        ),
      },
      responses: { 200: json(MyReading, "The new state"), ...errors },
    }),
    (c) => {
      const { bookId } = c.req.valid("param");
      const { id } = c.var.user;
      const { status, ifCurrent } = c.req.valid("json");
      reopen(c.var.db, id, bookId, status, { ifCurrent });
      return c.json(getMyReading(c.var.db, id, bookId), 200);
    },
  )
  .openapi(
    createRoute({
      method: "put",
      path: "/books/{bookId}/review",
      tags: ["Reading"],
      summary: "Rate a finished book, write a note and set the format",
      description: `Sets \`rating\`, \`note\`, \`format\` or several of them of the current read-through, or of \`readingId\`; a field left out stays as it is, so that a client changing one never sends back an outdated copy of the other. null clears one, and a blank note is none. The note is visible to the household. Only a read-through that is \`read\` or \`abandoned\` has a review, otherwise 409 \`not_finished\`; one that goes back to \`reading\` keeps its rating, note and \`format\`, and no answer shows the first two until it is finished or abandoned again. One that \`reopen\` puts back on \`want\` loses all three. Without \`readingId\`, \`ifCurrent\` names the current read-through the client saw, and another one gives 409 \`reading_changed\`; a \`readingId\` that is not one of the user's for this book (any more) gives 409 \`reading_changed\`. Sending the same review again changes nothing.`,
      request: {
        params: BookParams,
        ...jsonBody(
          z.object({
            rating: Rating.optional().openapi({
              description: "Stars, 1 to 5; null for none; left out to keep",
            }),
            note: z
              .string()
              .max(maxReviewNote)
              .nullable()
              .optional()
              .openapi({
                description: `At most ${maxReviewNote} characters; null for none; left out to keep`,
              }),
            format: Format.optional().openapi({
              description:
                "`print`, `ebook` or `audiobook`; null for none; left out to keep",
            }),
            readingId: z.string().optional(),
            ifCurrent: CurrentSeen,
          }),
        ),
      },
      responses: { 200: json(MyReading, "The new state"), ...errors },
    }),
    (c) => {
      const { bookId } = c.req.valid("param");
      const { id } = c.var.user;
      setReview(c.var.db, id, bookId, c.req.valid("json"));
      return c.json(getMyReading(c.var.db, id, bookId), 200);
    },
  )
  .openapi(
    createRoute({
      method: "put",
      path: "/books/{bookId}/start-date",
      tags: ["Reading"],
      summary: "Change the start date",
      description:
        "Of the current read-through; `date` null means the user does not remember. A day later than the UTC date plus one day (what the earliest time zone has reached) is refused with 400 `day_in_future`.",
      request: {
        params: BookParams,
        ...jsonBody(z.object({ date: IsoDate.nullable() })),
      },
      responses: { 200: json(MyReading, "The new state"), ...errors },
    }),
    (c) => {
      const { bookId } = c.req.valid("param");
      const { id } = c.var.user;
      setStartDate(c.var.db, c.var.clock, id, bookId, c.req.valid("json").date);
      return c.json(getMyReading(c.var.db, id, bookId), 200);
    },
  )
  .openapi(
    createRoute({
      method: "put",
      path: "/books/{bookId}/want-place",
      tags: ["Reading"],
      summary: "Move a book on the list of books to read",
      description:
        "Puts the book right `before` or right `after` another one the signed-in user wants to read, by that book's id. The list runs from top to bottom, `before` being above, and is one order for the books within reach and the wishlist; the household and the wishlist's link show the wishes in it. A book wanted later goes on top. 409 `not_wanted` when either book is not on the user's list (any more); nothing moves then. Sending the same request again changes nothing.",
      request: {
        params: BookParams,
        ...jsonBody(
          z.union([
            z.strictObject({ before: z.string() }),
            z.strictObject({ after: z.string() }),
          ]),
        ),
      },
      responses: { 200: json(MyReading, "The book's reading"), ...errors },
    }),
    (c) => {
      const { bookId } = c.req.valid("param");
      const { id } = c.var.user;
      setWantPlace(c.var.db, id, bookId, c.req.valid("json"));
      return c.json(getMyReading(c.var.db, id, bookId), 200);
    },
  )
  .openapi(
    createRoute({
      method: "get",
      path: "/household/activity",
      tags: ["Reading"],
      summary: "Recent household reading activity",
      description:
        "Started, finished, abandoned and added events across the household, newest first. Includes the signed-in user's own events (`own: true`). Books one person added are grouped by the day they were added in `timeZone` (UTC without it); an unknown zone is 400 `validation_failed`.",
      request: {
        query: PaginationQuery.extend({ timeZone: TimeZone.optional() }),
      },
      responses: {
        200: json(HouseholdActivityPage, "Newest first"),
        ...errors,
      },
    }),
    (c) =>
      c.json(
        listHouseholdActivity(c.var.db, c.var.user.id, c.req.valid("query")),
        200,
      ),
  )
  .openapi(
    createRoute({
      method: "get",
      path: "/household/current",
      tags: ["Reading"],
      summary: "Books other household members are reading now",
      responses: {
        200: json(
          z.object({ items: z.array(HouseholdCurrentItem) }),
          "Most recently started first",
        ),
        ...errors,
      },
    }),
    (c) =>
      c.json({ items: listHouseholdCurrent(c.var.db, c.var.user.id) }, 200),
  )
  .openapi(
    createRoute({
      method: "get",
      path: "/books/{bookId}/household",
      tags: ["Reading"],
      summary: "Other household members' current status for a book",
      request: { params: BookParams },
      responses: {
        200: json(
          z.object({ items: z.array(HouseholdReading) }),
          "Sorted by name",
        ),
        ...errors,
      },
    }),
    (c) => {
      const { bookId } = c.req.valid("param");
      return c.json(
        { items: householdReading(c.var.db, c.var.user.id, bookId) },
        200,
      );
    },
  )
  .openapi(
    createRoute({
      method: "get",
      path: "/books/{bookId}/next",
      tags: ["Reading"],
      summary: "What the signed-in user could read after a book",
      description:
        "At most four books that are within reach now: with a copy that is not lent, with a file, or borrowed. First the next volume of the book's series, the one with the lowest number above the book's that the user has neither read nor is reading. When every copy of that one is lent and it has no file, or the user abandoned it, no later one takes its place. A volume of which the household has no copy and no file and which it has not borrowed is passed over, whoever wants to read it. Books with the same number are editions of one volume, and one of them read is the volume read. Then the user's list of books to read, in its order, without other editions of the book or of the volume offered. Empty when there is nothing to offer.",
      request: { params: BookParams },
      responses: {
        200: json(
          z.object({ items: z.array(NextBook) }),
          "The next volume first, then the wanted books",
        ),
        ...errors,
      },
    }),
    (c) => {
      const { bookId } = c.req.valid("param");
      return c.json({ items: nextBooks(c.var.db, c.var.user.id, bookId) }, 200);
    },
  )
  .openapi(
    createRoute({
      method: "get",
      path: "/positions",
      tags: ["Reading"],
      summary: "Where the signed-in user is in their files",
      description:
        "Newest `reachedAt` first, or with `since` only what changed after that revision. A device that keeps the highest `revision` it has seen and sends it as `since` gets every later change, also one made while it pages. A position goes when its file does, which `since` does not show. When `startId` is not the one of the last list, a backup may have been restored: list everything again, and save the device's own positions again that the list lacks or has with an earlier `reachedAt`.",
      request: { query: PositionQuery },
      responses: {
        200: json(
          PositionPage,
          "The positions, and the server's now and start",
        ),
        ...errors,
      },
    }),
    (c) =>
      c.json(
        listPositions(
          c.var.db,
          c.var.user.id,
          c.req.valid("query"),
          c.var.clock,
          c.var.startId,
        ),
        200,
      ),
  )
  .openapi(
    createRoute({
      method: "get",
      path: "/positions/{fileId}",
      tags: ["Reading"],
      summary: "Where the signed-in user is in one file",
      request: { params: z.object({ fileId: z.string() }) },
      responses: { 200: json(Position, "What is stored"), ...errors },
    }),
    (c) =>
      c.json(
        readPosition(c.var.db, c.var.user.id, c.req.valid("param").fileId),
        200,
      ),
  )
  .openapi(
    createRoute({
      method: "put",
      path: "/positions/{fileId}",
      tags: ["Reading"],
      summary: "Save where you are in a file",
      description:
        "The later `reachedAt` wins, so a request that arrives late changes nothing. A time in the future counts as now: a device whose clock is off adds the difference to the list's `serverTime` first. The answer is what is stored afterwards, and repeating a request changes nothing.",
      request: {
        params: z.object({ fileId: z.string() }),
        ...jsonBody(PositionInput),
      },
      responses: { 200: json(Position, "What is stored"), ...errors },
    }),
    (c) => {
      const { fileId } = c.req.valid("param");
      return c.json(
        savePosition(
          c.var.db,
          c.var.user.id,
          fileId,
          c.req.valid("json"),
          c.var.clock,
        ),
        200,
      );
    },
  );
