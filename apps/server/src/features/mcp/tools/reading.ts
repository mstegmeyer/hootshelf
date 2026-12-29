import {
  clock,
  isFinalEntry,
  maxReviewNote,
  outrankedBy,
  type Reached,
} from "@hootshelf/core";
import type { InferResponseType } from "hono/client";
import { z } from "zod";
import { type Api, Refusal, unwrap } from "../api.ts";
import { type MyReading, parseTime, readingShape } from "../shapes.ts";
import { asks, defineTool } from "../tool.ts";

type ReadingItem = InferResponseType<
  Api["reading"]["current"]["$get"],
  200
>["items"][number];
type Current = NonNullable<MyReading["current"]>;

const BookId = z.uuid().describe("The book's id, from search_library");

const myReading = (api: Api, bookId: string) =>
  unwrap(api.reading.books[":bookId"].$get({ param: { bookId } }));

function listedBook({ book, page, time, ...read }: ReadingItem) {
  return {
    id: book.id,
    title: book.title,
    authors: book.authors,
    startedOn: read.startedOn ?? undefined,
    endedOn: read.endedOn ?? undefined,
    rating: read.rating ?? undefined,
    note: read.note ?? undefined,
    page: page ?? undefined,
    time: time === null ? undefined : clock(time),
    pages: book.pageCount ?? undefined,
    length: book.duration ? clock(book.duration) : undefined,
    inLibrary: read.inLibrary,
    borrowedFrom: read.borrowedFrom ?? undefined,
  };
}

export const listReading = defineTool({
  name: "list_reading",
  description:
    "The person's own reading, one list at a time: what they are reading, want to read, finished or gave up on. For one book use get_book.",
  input: z
    .object({
      list: z
        .enum(["reading", "want_at_hand", "wishlist", "finished", "abandoned"])
        .describe(
          "reading: being read now, all at once; want_at_hand: wanted, and the library has a copy or file or has borrowed it; wishlist: wanted, and it has neither; finished: read, in the year given; abandoned: given up on",
        ),
      year: z
        .union([z.number().int().min(0).max(9999), z.literal("undated")])
        .optional()
        .describe(
          "Needed for finished, and only used there: the year the books were finished in, or undated for those without a day",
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
        .describe("How many books a page holds"),
    })
    .refine((input) => input.list !== "finished" || input.year !== undefined, {
      message: "finished needs a year, or undated",
      path: ["year"],
    }),
  writes: false,
  async run({ api }, { list, year, cursor, limit }) {
    if (list === "reading") {
      const { items } = await unwrap(api.reading.current.$get());
      return {
        books: items.map(listedBook),
        total: items.length,
        nextCursor: null,
      };
    }
    const query = { cursor, limit: String(limit) };
    const page = await unwrap(
      list === "finished"
        ? api.reading.finished.$get({
            query: { ...query, year: String(year) },
          })
        : list === "abandoned"
          ? api.reading.abandoned.$get({ query })
          : api.reading.want.$get({
              query: {
                ...query,
                reach: list === "wishlist" ? "wishlist" : "within",
              },
            }),
    );
    return {
      books: page.items.map(listedBook),
      total: page.total,
      nextCursor: page.nextCursor,
    };
  },
});

type Loss = { rating?: number; note?: string; finishedOn?: string };

function asksToLose({ rating, note, finishedOn }: Loss) {
  const named = [
    rating !== undefined && `your rating (${rating})`,
    note !== undefined && "your note",
    finishedOn !== undefined && `the finish day (${finishedOn})`,
  ].filter((part) => part !== false);
  const last = named.pop();
  const list = named.length ? `${named.join(", ")} and ${last}` : last;
  return asks(
    "would_lose",
    `This would remove from the current reading ${list}. Nothing was changed. Call again with confirmLoss: true to go ahead.`,
    { lost: { rating, note, finishedOn } },
  );
}

const reviewOf = ({ rating, note }: Current): Loss => ({
  rating: rating ?? undefined,
  note: note ?? undefined,
});

/** For the second change of a tool: a refusal then still tells of the first. */
async function after<T>(done: string, second: Promise<T>) {
  try {
    return await second;
  } catch (error) {
    if (!(error instanceof Refusal)) throw error;
    throw new Refusal(error.code, `${done}: ${error.message}`, error.details);
  }
}

type Status = "want" | "reading" | "read" | "abandoned";

/** What a change of status, and of the review with it, would take away. */
function lossOfStatus(
  current: Current | null,
  status: Status,
  day: string,
  note: string | undefined,
  undoFinish: boolean,
): Loss {
  if (!current) return {};
  const finishedOn = current.endedOn ?? undefined;
  if (current.status === "read") {
    if (undoFinish) return { ...reviewOf(current), finishedOn };
    // The API refuses to abandon a finished book, so nothing is at stake.
    if (status === "abandoned") return {};
  }
  // Wanting it starts a new read-through and the abandoned one keeps its review.
  if (current.status === "abandoned" && !undoFinish && status === "reading") {
    return reviewOf(current);
  }
  return {
    finishedOn:
      current.status === "read" && status === "read" && day !== finishedOn
        ? finishedOn
        : undefined,
    note:
      current.note !== null &&
      note !== undefined &&
      note.trim() !== current.note
        ? current.note
        : undefined,
  };
}

export const setReadingStatus = defineTool({
  name: "set_reading_status",
  description:
    "Sets whether the person wants to read a book, is reading it, has read it or gave up on it, with a rating and note for the last two. To record how far they are use log_progress, which also marks the book as read at the last page. On a finished book, read with another day changes the finish day; if they read it again, set reading first, then read. want or reading on a finished book starts a new read-through and keeps the finished one; with undoFinish: true it takes the finishing back instead, for a book that was marked read by mistake. When the answer is done: false, repeat with confirmLoss: true only if the person agrees to the loss it names.",
  input: z
    .object({
      bookId: BookId,
      status: z.enum(["want", "reading", "read", "abandoned"]),
      day: z
        .union([z.iso.date(), z.literal("unknown")])
        .describe(
          "YYYY-MM-DD in the person's own calendar: the day they started, finished or gave up, or today for want. Never guess it; ask. unknown only with read, when they do not remember",
        ),
      rating: z
        .number()
        .int()
        .min(1)
        .max(5)
        .optional()
        .describe("Stars, only with read or abandoned"),
      note: z
        .string()
        .max(maxReviewNote)
        .optional()
        .describe(
          "What the person says about the book, seen by the whole household, only with read or abandoned. It replaces the note there is; an empty one removes it",
        ),
      undoFinish: z
        .boolean()
        .default(false)
        .describe(
          "Only with want or reading: take back that the book was marked read, with its finish day, rating and note",
        ),
      confirmLoss: z
        .boolean()
        .default(false)
        .describe("The person agrees to the loss an earlier answer named"),
    })
    .superRefine(({ status, day, rating, note, undoFinish }, ctx) => {
      const ended = status === "read" || status === "abandoned";
      const refuse = (path: string, message: string) =>
        ctx.addIssue({ code: "custom", path: [path], message });
      if (day === "unknown" && status !== "read") {
        refuse("day", "unknown goes only with read");
      }
      if (!ended && rating !== undefined) {
        refuse("rating", "goes only with read or abandoned");
      }
      if (!ended && note !== undefined) {
        refuse("note", "goes only with read or abandoned");
      }
      if (ended && undoFinish) {
        refuse("undoFinish", "goes only with want or reading");
      }
    }),
  writes: true,
  async run({ api }, input) {
    const { bookId, status, day, rating, note, undoFinish } = input;
    const param = { bookId };
    const before = await myReading(api, bookId);
    const { current } = before;
    const loss = lossOfStatus(current, status, day, note, undoFinish);
    if (
      !input.confirmLoss &&
      Object.values(loss).some((value) => value !== undefined)
    ) {
      return asksToLose(loss);
    }

    const ifCurrent = current && { id: current.id, status: current.status };
    let state: MyReading;
    if (status === "read") {
      const date = day === "unknown" ? null : day;
      state = await unwrap(
        api.reading.books[":bookId"].finish.$post({
          param,
          json: { date, ifCurrent },
        }),
      );
    } else if (undoFinish && status !== "abandoned") {
      state = await unwrap(
        api.reading.books[":bookId"].reopen.$post({
          param,
          json: { status, ifCurrent },
        }),
      );
    } else {
      state = await unwrap(
        api.reading.books[":bookId"].$put({
          param,
          json: { status, date: day, ifCurrent },
        }),
      );
    }

    if (rating !== undefined || note !== undefined) {
      const seen = state.current && {
        id: state.current.id,
        status: state.current.status,
      };
      state = await after(
        `The book was marked as ${status}, but the rating and note were not saved`,
        unwrap(
          api.reading.books[":bookId"].review.$put({
            param,
            json: { rating, note, ifCurrent: seen },
          }),
        ),
      );
    }

    const notes: string[] = [];
    if (current && state.current?.id !== current.id) {
      notes.push("A new read-through began; the earlier one stays.");
    }
    if (rating !== undefined && current?.rating && rating !== current.rating) {
      notes.push(`The rating was ${current.rating} before.`);
    }
    const endedOn = current?.endedOn;
    if (
      current?.status === "abandoned" &&
      status === "abandoned" &&
      endedOn &&
      endedOn !== day
    ) {
      notes.push(
        `It was already abandoned on ${endedOn}; that day is unchanged.`,
      );
    }
    return { done: true, reading: readingShape(state), notes };
  },
});

const reachedBy = ({ page, time }: Reached) =>
  page === null ? `time ${clock(time ?? 0)}` : `page ${page}`;

export const logProgress = defineTool({
  name: "log_progress",
  description:
    "Records how far the person is in a book they are reading; set_reading_status with reading comes first for one they are not. The last page marks the book as read. With correct: true the entry replaces their latest one, for a page or time logged wrongly; older entries are corrected in the app. When the answer is done: false, repeat with confirmLoss: true only if the person agrees to the loss it names.",
  input: z
    .object({
      bookId: BookId,
      day: z.iso
        .date()
        .describe(
          "YYYY-MM-DD in the person's own calendar, the day they got there. Never guess it; ask",
        ),
      page: z
        .number()
        .int()
        .min(0)
        .optional()
        .describe("The page reached; give either page or time"),
      time: z
        .string()
        .optional()
        .describe(
          "How far into the audiobook, from its start, as h:mm or h:mm:ss",
        ),
      pageCount: z
        .number()
        .int()
        .min(1)
        .optional()
        .describe(
          "How many pages the book has; saved only on a book that has no page count yet",
        ),
      correct: z
        .boolean()
        .default(false)
        .describe(
          "Replace the latest entry of the current read-through with this one. It does not change the finish day of a finished book; set_reading_status does",
        ),
      confirmLoss: z
        .boolean()
        .default(false)
        .describe("The person agrees to the loss an earlier answer named"),
    })
    .refine((i) => (i.page === undefined) !== (i.time === undefined), {
      message: "Give either page or time",
    }),
  writes: true,
  async run({ api }, input) {
    const { bookId, day, page, pageCount, correct } = input;
    const param = { bookId };
    let time: number | undefined;
    if (input.time !== undefined) {
      const parsed = parseTime(input.time);
      if (parsed === null) {
        throw new Refusal(
          "validation_failed",
          "time: give h:mm or h:mm:ss, such as 3:25 or 3:25:10",
        );
      }
      time = parsed;
    }
    const { current } = await myReading(api, bookId);
    const [latest] = current?.entries ?? [];
    let replaced: {
      current: Current;
      entry: Current["entries"][number];
    } | null = null;
    if (correct) {
      if (!current || !latest) {
        throw new Refusal(
          "nothing_to_correct",
          "Nothing is logged to correct in the current read-through",
        );
      }
      replaced = { current, entry: latest };
      const book = await unwrap(
        api.books[":id"].$get({ param: { id: bookId } }),
      );
      const totals = {
        pageCount: book.pageCount ?? pageCount ?? null,
        duration: book.duration,
      };
      const finishedBook = current.status === "read";
      // A time is given in whole seconds, the length has more.
      const atEnd =
        (page !== undefined && page === totals.pageCount) ||
        (time !== undefined &&
          !!totals.duration &&
          clock(time) === clock(totals.duration));
      if (finishedBook && atEnd) {
        throw new Refusal(
          "already_finished",
          "The book is already finished. To change the finish day use set_reading_status with status read and that day",
        );
      }
      // The correction sent again replaces the latest entry again, so it has
      // to be the latest one itself.
      const later = outrankedBy(
        current.entries.slice(1),
        { date: day, page: page ?? null, time: time ?? null },
        totals,
      );
      if (later) {
        throw new Refusal(
          "later_entry",
          `Nothing was changed: the entry of ${later.date} (${reachedBy(later)}) would still come after this one. The person can correct older entries in the app`,
        );
      }
      // Deleting the entry that finishing added reopens the book.
      const review = reviewOf(current);
      if (
        finishedBook &&
        !input.confirmLoss &&
        (review.rating !== undefined || review.note !== undefined) &&
        isFinalEntry(latest, current, totals)
      ) {
        return asksToLose({
          ...review,
          finishedOn: current.endedOn ?? undefined,
        });
      }
    }

    let state: MyReading = await unwrap(
      api.reading.books[":bookId"].progress.$post({
        param,
        json: {
          date: day,
          page,
          time,
          pageCount,
          readingId: replaced?.current.id,
        },
      }),
    );
    const finished = (read: MyReading) => read.current?.status === "read";
    const justFinished = current?.status !== "read" && finished(state);

    const notes: string[] = [];
    if (replaced) {
      const { entry } = replaced;
      const reached = reachedBy(entry);
      try {
        state = await after(
          `The new entry was logged, but the old one (${entry.date}, ${reached}) was not deleted`,
          unwrap(
            api.reading.books[":bookId"].progress[":id"].$delete({
              param: { bookId, id: entry.id },
            }),
          ),
        );
      } catch (error) {
        // Gone already: the deletion is what was wanted.
        if (!(error instanceof Refusal) || error.code !== "not_found") {
          throw error;
        }
        state = await myReading(api, bookId);
      }
      notes.push(`The entry of ${entry.date} (${reached}) was replaced.`);
      if (replaced.current.status === "read" && !finished(state)) {
        const { endedOn } = replaced.current;
        notes.push(
          `The book is being read again, no longer finished on ${endedOn}.`,
        );
      }
    }
    if (justFinished && finished(state)) {
      notes.push(
        `That was the last page, so the book is now marked as read, finished on ${day}.`,
      );
    }
    return { done: true, reading: readingShape(state), notes };
  },
});
