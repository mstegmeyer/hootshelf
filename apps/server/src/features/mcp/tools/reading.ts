import {
  clock,
  finishesBook,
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

type Entry = Current["entries"][number];
type Totals = { pageCount: number | null; duration: number | null };

async function totalsOf(api: Api, bookId: string): Promise<Totals> {
  const book = await unwrap(api.books[":id"].$get({ param: { id: bookId } }));
  return { pageCount: book.pageCount, duration: book.duration };
}

const reachedBy = ({ page, time }: Reached) =>
  page === null ? `time ${clock(time ?? 0)}` : `page ${page}`;

type Loss = {
  rating?: number;
  note?: string;
  finishedOn?: string;
  gaveUpOn?: string;
  /** What is reached in the entries that go with the finish day. */
  finalEntries?: string[];
};

function nameLoss(
  { rating, note, finishedOn, gaveUpOn, finalEntries }: Loss,
  noteName: string,
) {
  const named = [
    rating !== undefined && `your rating (${rating})`,
    note !== undefined && noteName,
    finishedOn !== undefined && `the finish day (${finishedOn})`,
    gaveUpOn !== undefined && `the day it was given up (${gaveUpOn})`,
    finalEntries !== undefined &&
      `the ${finalEntries.length > 1 ? "entries" : "entry"} at the end of the book (${finalEntries.join(", ")})`,
  ].filter((part) => part !== false);
  const last = named.pop();
  return named.length ? `${named.join(", ")} and ${last}` : last;
}

/** Whether there is something to ask about; a day given up alone is not. */
const needsSay = ({ rating, note, finishedOn }: Loss) =>
  rating !== undefined || note !== undefined || finishedOn !== undefined;

/** Names the note's text, so that it can be written again. */
const removed = (loss: Loss) =>
  `Removed: ${nameLoss(loss, `your note (${JSON.stringify(loss.note)})`)}.`;

function asksToLose(loss: Loss) {
  return asks(
    "would_lose",
    `This would remove from the current reading ${nameLoss(loss, "your note")}. Nothing was changed. Call again with confirmLoss: true to go ahead.`,
    { lost: loss },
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
  totals: Totals | null,
): Loss {
  if (!current) return {};
  const finishedOn = current.endedOn ?? undefined;
  // Undoing the finish, or forgetting its day, deletes these entries too.
  const finalEntries = () => {
    const entries = totals
      ? current.entries.filter((e) => isFinalEntry(e, current, totals))
      : [];
    return entries.length ? entries.map(reachedBy) : undefined;
  };
  if (current.status === "read") {
    if (undoFinish) {
      return { ...reviewOf(current), finishedOn, finalEntries: finalEntries() };
    }
    // The API refuses to abandon a finished book, so nothing is at stake.
    if (status === "abandoned") return {};
  }
  // Wanting it starts a new read-through and the abandoned one keeps its review.
  if (current.status === "abandoned" && !undoFinish && status === "reading") {
    return { ...reviewOf(current), gaveUpOn: finishedOn };
  }
  const newDay =
    current.status === "read" && status === "read" && day !== finishedOn;
  return {
    finishedOn: newDay ? finishedOn : undefined,
    finalEntries: newDay && day === "unknown" ? finalEntries() : undefined,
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
  destructive: true,
  async run({ api }, input) {
    const { bookId, status, day, rating, note, undoFinish } = input;
    const param = { bookId };
    const before = await myReading(api, bookId);
    const { current } = before;
    const totals =
      current?.status === "read" ? await totalsOf(api, bookId) : null;
    const loss = lossOfStatus(current, status, day, note, undoFinish, totals);
    if (!input.confirmLoss && needsSay(loss)) return asksToLose(loss);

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
      const before = loss.finishedOn
        ? ` (the finish day was ${loss.finishedOn} before)`
        : "";
      state = await after(
        `The book was marked as ${status}${before}, but the rating and note were not saved`,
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
    if (needsSay(loss)) notes.push(removed(loss));
    if (rating !== undefined && current?.rating && rating !== current.rating) {
      notes.push(`The rating was ${current.rating} before.`);
    }
    const endedOn = current?.endedOn;
    if (current?.status === "abandoned" && endedOn) {
      if (status === "abandoned" && endedOn !== day) {
        notes.push(
          `It was already abandoned on ${endedOn}; that day is unchanged.`,
        );
      }
      const named = needsSay(loss) && loss.gaveUpOn !== undefined;
      if ((status === "reading" || status === "read") && !named) {
        notes.push(`It was given up on ${endedOn} before.`);
      }
    }
    if (status === "reading" && state.current?.startedOn !== day) {
      const startedOn = state.current?.startedOn;
      notes.push(
        startedOn
          ? `It is recorded as started on ${startedOn}; ${day} was not saved.`
          : `No start day is recorded; ${day} was not saved.`,
      );
    }
    return { done: true, reading: readingShape(state), notes };
  },
});

type NewEntry = Reached & { date: string };

const sameEntry = (a: NewEntry, b: NewEntry) =>
  a.date === b.date &&
  a.page === b.page &&
  (a.time === null || b.time === null
    ? a.time === b.time
    : clock(a.time) === clock(b.time));

/**
 * Whether `entry` may replace the latest one: throws where it may not, and
 * answers the question to put first when that would lose something.
 */
function checkCorrection(
  current: Current,
  latest: Entry,
  entry: NewEntry,
  totals: Totals,
  confirmed: boolean,
) {
  const finishedBook = current.status === "read";
  // A time is given in whole seconds, the length has more.
  const atEnd =
    (entry.page !== null && entry.page === totals.pageCount) ||
    (entry.time !== null &&
      !!totals.duration &&
      clock(entry.time) === clock(totals.duration));
  if (finishedBook && atEnd) {
    throw new Refusal(
      "already_finished",
      "The book is already finished. To change the finish day use set_reading_status with status read and that day",
    );
  }
  // The correction sent again replaces the latest entry again, so it has to be
  // the latest one itself.
  const later = outrankedBy(current.entries.slice(1), entry, totals);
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
    !confirmed &&
    needsSay(review) &&
    isFinalEntry(latest, current, totals)
  ) {
    return asksToLose({ ...review, finishedOn: current.endedOn ?? undefined });
  }
}

export const logProgress = defineTool({
  name: "log_progress",
  description:
    "Records how far the person is in a book they are reading; set_reading_status with reading comes first for one they are not reading yet. A book already marked as read takes no new entry, unless they are reading it again. The last page marks the book as read; the end of an audiobook does not, so use set_reading_status with read for that. With correct: true the entry replaces their latest one, for a page or time logged wrongly. The latest is the entry with the last day and, on that day, the one furthest into the book, not the one logged last; older entries are corrected in the app. When the answer is done: false, repeat with confirmLoss: true only if the person agrees to the loss it names.",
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
          "Replace the latest entry of the current read-through (the last day, and on it the one furthest into the book) with this one. It does not change the finish day of a finished book; set_reading_status does",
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
  destructive: true,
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
    const before = await myReading(api, bookId);
    const { current } = before;
    if (!correct && current?.status === "read") {
      const finishedOn = current.endedOn
        ? `, finished on ${current.endedOn}`
        : ", with no finish day";
      throw new Refusal(
        "already_finished",
        `Nothing was logged: the book is already marked as read${finishedOn}. Only if they are reading it again, use set_reading_status with status reading first`,
      );
    }
    const latest = current?.entries[0];
    if (correct && !latest) {
      throw new Refusal(
        "nothing_to_correct",
        "Nothing is logged to correct in the current read-through",
      );
    }
    const stored = await totalsOf(api, bookId);
    const withCount = {
      pageCount: stored.pageCount ?? pageCount ?? null,
      duration: stored.duration,
    };
    const entry = { date: day, page: page ?? null, time: time ?? null };
    const reading = current?.status === "reading";
    const finishes = reading && finishesBook(page, withCount.pageCount);
    // Logged once is enough, but only logging the last page finishes the book.
    const skip =
      !finishes &&
      (correct || reading) &&
      !!current?.entries.some((logged) => sameEntry(logged, entry));
    // Only a posted entry saves the count, and the API orders entries without
    // one that is not saved.
    const totals = skip ? stored : withCount;
    // There is one whenever there is an entry to correct.
    const replaced = correct && current && latest ? { current, latest } : null;
    if (replaced) {
      const question = checkCorrection(
        replaced.current,
        replaced.latest,
        entry,
        totals,
        input.confirmLoss,
      );
      if (question) return question;
    }

    // Deleting the entry that says the same, or that counts as the one that
    // finished the book, would undo what is being logged.
    const old =
      replaced &&
      !sameEntry(replaced.latest, entry) &&
      !(finishes && isFinalEntry(replaced.latest, { endedOn: day }, totals))
        ? replaced.latest
        : null;

    let state: MyReading = skip
      ? before
      : await unwrap(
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

    const notes: string[] = [];
    if (old) {
      const reached = reachedBy(old);
      const deletion = unwrap(
        api.reading.books[":bookId"].progress[":id"].$delete({
          param: { bookId, id: old.id },
        }),
      );
      try {
        state = await (skip
          ? deletion
          : after(
              `The new entry was logged, but the old one (${old.date}, ${reached}) was not deleted`,
              deletion,
            ));
      } catch (error) {
        // Gone already: the deletion is what was wanted.
        if (!(error instanceof Refusal) || error.code !== "not_found") {
          throw error;
        }
        state = await myReading(api, bookId);
      }
      notes.push(`The entry of ${old.date} (${reached}) was replaced.`);
    } else if (skip) {
      notes.push("That entry is already logged, so it was not logged again.");
    }
    if (skip && pageCount !== undefined && stored.pageCount === null) {
      notes.push(
        "The page count was not saved; it can go with the next entry.",
      );
    }
    if (replaced?.current.status === "read" && !finished(state)) {
      const { endedOn } = replaced.current;
      notes.push(
        `The book is being read again, no longer finished on ${endedOn}.`,
      );
      const review = reviewOf(replaced.current);
      if (needsSay(review)) {
        notes.push(removed({ ...review, finishedOn: endedOn ?? undefined }));
      }
    }
    if (current?.status !== "read" && finished(state)) {
      notes.push(
        `That was the last page, so the book is now marked as read, finished on ${day}.`,
      );
    }
    const later =
      !correct && outrankedBy(current?.entries ?? [], entry, totals);
    if (later && !sameEntry(later, entry)) {
      notes.push(
        `The latest entry is still ${later.date} (${reachedBy(later)}), and correct: true would replace that one.`,
      );
    }
    return { done: true, reading: readingShape(state), notes };
  },
});
