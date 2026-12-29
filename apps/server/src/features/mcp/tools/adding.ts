import { extraIsbns, fold, maxPages } from "@hootshelf/core";
import type { InferResponseType } from "hono/client";
import { z } from "zod";
import { bookFormats } from "../../../db/schema.ts";
import { comparable } from "../../books/matches.ts";
import { BookFields } from "../../books/routes.ts";
import { ContactName } from "../../contacts/routes.ts";
import { inTurn } from "../../files/turns.ts";
import { type Api, after, Refusal, unwrap } from "../api.ts";
import { bookId, isbn13Of } from "../inputs.ts";
import { findPerson, knownAlready } from "../people.ts";
import {
  borrowedFrom,
  copyLine,
  genreName,
  type KnownBook,
  knownLine,
  seriesLine,
} from "../shapes.ts";
import { asks, defineTool } from "../tool.ts";

type Candidate = InferResponseType<
  Api["metadata"]["isbn"][":isbn"]["$get"],
  200
>;

/** The fields that add_book and add_to_book share. */
const ownership = {
  locationId: z
    .uuid()
    .optional()
    .describe("The place the printed copy goes to, from list_locations"),
  format: z.enum(bookFormats).optional().describe("The printed copy's binding"),
  person: ContactName.optional().describe(
    "Whom it is borrowed from; needed with borrowed. A name is matched ignoring case and accents",
  ),
  newPerson: z
    .boolean()
    .optional()
    .describe("The name is a new person's, to be added"),
  dueOn: z.iso
    .date()
    .optional()
    .describe(
      "With borrowed: the day it should be back by, if agreed; not before day",
    ),
};

const differentFrom = (what: string) =>
  z
    .array(z.uuid())
    .default([])
    .describe(
      `Only after a question: the ids of the ${what} it named, once the person says that this one is a different one. Keep the ids already listed`,
    );

type Owned = { locationId?: string; format?: string };
type Lent = { person?: string; newPerson?: boolean; dueOn?: string };

/** Refuses what the chosen kind of ownership would drop. */
function refuseStray(
  ctx: z.RefinementCtx,
  input: Owned & Lent,
  { borrowed, printed }: { borrowed: boolean; printed: boolean },
) {
  const refuse = (path: string, message: string) =>
    ctx.addIssue({ code: "custom", path: [path], message });
  for (const field of ["person", "newPerson", "dueOn"] as const) {
    if (!borrowed && input[field] !== undefined) {
      refuse(field, "goes only with borrowed");
    }
  }
  for (const field of ["locationId", "format"] as const) {
    if (!printed && input[field] !== undefined) {
      refuse(field, "goes only with a printed copy of the household's");
    }
  }
  if (borrowed && input.person === undefined) {
    refuse("person", "needed with borrowed; ask whom it is borrowed from");
  }
}

const dayNeeded = () =>
  new Refusal(
    "day_needed",
    "Nothing was changed: give day, YYYY-MM-DD in the person's own calendar. Ask them; never guess it",
  );

function assertDueAfter(day: string, dueOn: string | undefined) {
  if (dueOn !== undefined && dueOn < day) {
    throw new Refusal(
      "due_before_start",
      "Nothing was changed: dueOn is before day",
    );
  }
}

async function assertPlace(api: Api, locationId: string | undefined) {
  if (!locationId) return;
  const { items } = await unwrap(api.locations.$get());
  if (!items.some((place) => place.id === locationId)) {
    throw new Refusal(
      "unknown_location",
      "Nothing was changed: there is no place with that id. list_locations names the places",
    );
  }
}

/** The book that has this ISBN, if one does. */
async function withIsbn(api: Api, isbn: string) {
  const { items } = await unwrap(api.books.known.$get({ query: { isbn } }));
  return items.find((item) => item.match === "isbn");
}

/** What the household has of the book: printed copies and files. */
const holdings = ({ copies, files }: KnownBook) => ({
  copies: copies.length ? copies.map(copyLine) : undefined,
  files: files.length ? files.map((file) => file.format) : undefined,
});

const bookWith = (item: KnownBook) => ({
  ...knownLine(item),
  ...holdings(item),
});

type Kind = "owned" | "borrowed" | "wanted";

/** What to call instead of adding a book that Hootshelf has already. */
function insteadOf(as: Kind, startReading: boolean | undefined) {
  const read = startReading
    ? " To record that they are reading it, call set_reading_status with reading."
    : "";
  if (as === "wanted") {
    return startReading
      ? "To record that they are reading it, call set_reading_status with reading and that bookId."
      : "To put it on their want list, call set_reading_status with want and that bookId; if the status in its reading is want already, nothing is to be done, and if it is another one, tell them before you change it.";
  }
  if (as === "borrowed") {
    return `If it is borrowed from that person already (borrowedFrom), it is recorded and nothing is to be done; otherwise call add_to_book with that bookId and as: borrowed.${read}`;
  }
  return `If it has a printed copy (copies), that may be the one you have just added: nothing is to be done then, and for one more call add_to_book with that bookId and as: copy. Without copies the household has no printed copy, even when inLibrary (files names its e-book or audiobook): call add_to_book with that bookId and as: copy to record theirs.${read}`;
}

function knownIsbn(
  item: KnownBook,
  as: Kind,
  startReading: boolean | undefined,
) {
  return asks(
    "known_isbn",
    `Hootshelf already has a book with this ISBN, ${JSON.stringify(item.book.title)} (id in book). Nothing was changed. ${insteadOf(as, startReading)}`,
    { book: knownLine(item), ...holdings(item) },
  );
}

/** Books that may be this one: the same title and first author. */
async function sameBooks(api: Api, title: string, authors: string[]) {
  const known = async (query: { q: string } | { title: string }) =>
    (await unwrap(api.books.known.$get({ query }))).items;
  const matched = await known({ title, author: authors } as { title: string });
  // The first author is part of that match, so a book typed in without one, or
  // a call without one, needs the title alone.
  const byTitle = authors.length
    ? await known({ title })
    : (await known({ q: title })).filter(
        (item) => fold(item.book.title) === fold(title),
      );
  const ids = new Set(matched.map((item) => item.book.id));
  return [...matched, ...byTitle.filter((item) => !ids.has(item.book.id))];
}

async function lookUp(api: Api, isbn: string): Promise<Candidate> {
  try {
    return await unwrap(api.metadata.isbn[":isbn"].$get({ param: { isbn } }));
  } catch (error) {
    if (!(error instanceof Refusal)) throw error;
    const advice = {
      metadata_not_found:
        "No catalogue knows this ISBN. Nothing was changed. Ask the person for the title and authors and call again with them and the isbn",
      metadata_unavailable:
        "The catalogues did not answer. Nothing was changed. Either try again later, or ask the person for the title and authors and call again with them and the isbn",
    }[error.code];
    if (!advice) throw error;
    throw new Refusal(error.code, advice);
  }
}

/** A catalogue's text, cut to what a book takes. */
const cut = (text: string | null | undefined, max: number) =>
  text?.trim().slice(0, max).trim() || undefined;

/** A catalogue's value, left out when a book does not take it. */
const within = <T>(field: z.ZodType, value: T | null | undefined) =>
  value != null && field.safeParse(value).success ? value : undefined;

/**
 * A catalogue's result as a book, as the web app's `fromCandidate` takes it,
 * within the limits of `POST /books`: what is beyond them was never sent by
 * the person, who could not change it.
 */
function fromCandidate(candidate: Candidate) {
  const { series } = candidate;
  return {
    title: cut(candidate.title, 500),
    subtitle: cut(candidate.subtitle, 500),
    authors: candidate.authors
      .flatMap((author) => cut(author, 200) ?? [])
      .slice(0, 20),
    description: cut(candidate.description, 10_000),
    pageCount: within(BookFields.shape.pageCount, candidate.pageCount),
    publishedYear: within(
      BookFields.shape.publishedYear,
      candidate.publishedYear,
    ),
    language: cut(candidate.language, 50),
    genreId: candidate.genreId,
    // A series the library lacks would be created, so it is left out.
    ...(series?.id
      ? {
          seriesId: series.id,
          seriesPosition: within(
            BookFields.shape.seriesPosition,
            series.position,
          ),
        }
      : {}),
    coverUrl: within(z.url().max(2000), candidate.coverUrl),
    sources: candidate.sources,
  };
}

type Given = {
  authors?: string[];
  pageCount?: number;
  publishedYear?: number;
  language?: string;
  format?: string;
};

/** What was saved that the person did not give and so came from the catalogue. */
function takenFrom(
  created: InferResponseType<Api["books"]["$post"], 201>,
  given: Given,
  candidate: Candidate,
  as: Kind,
) {
  const { series } = created;
  return {
    title: created.title,
    authors: given.authors ? undefined : created.authors,
    subtitle: created.subtitle ?? undefined,
    publishedYear: given.publishedYear
      ? undefined
      : (created.publishedYear ?? undefined),
    pageCount: given.pageCount ? undefined : (created.pageCount ?? undefined),
    language: given.language ? undefined : (created.language ?? undefined),
    genre: created.genre ? genreName(created.genre) : undefined,
    series: series ? seriesLine(series) : undefined,
    binding:
      as === "owned" && !given.format
        ? (candidate.format ?? undefined)
        : undefined,
    cover: created.coverUrl !== null,
    description: created.description !== null,
  };
}

export const addBook = defineTool({
  name: "add_book",
  description:
    "Adds a book that Hootshelf does not have yet: as owned (a printed copy of the household's), borrowed (from someone) or wanted (on the person's want-to-read list). Give a title, or only an isbn to take the details from the book catalogues. With a title no catalogue is asked: the given details are saved, and the isbn with them. With only an isbn, authors, pageCount, publishedYear, language and format that are given too win over the catalogue's. A book that is in Hootshelf already gets a copy or a loan with add_to_book instead. When the answer is done: false, nothing was added; do what it says.",
  input: z
    .strictObject({
      isbn: z.string().optional().describe("ISBN-10 or ISBN-13"),
      title: BookFields.shape.title.optional(),
      authors: z
        .array(z.string().trim().min(1).max(200))
        .min(1)
        .max(20)
        .optional()
        .describe("The authors' names, the first author first"),
      pageCount: z.number().int().min(1).max(maxPages).optional(),
      publishedYear: z.number().int().min(0).max(9999).optional(),
      language: z
        .string()
        .trim()
        .min(1)
        .max(50)
        .optional()
        .describe("A language code such as en or de"),
      as: z.enum(["owned", "borrowed", "wanted"]),
      ...ownership,
      startReading: z
        .boolean()
        .optional()
        .describe(
          "The person starts reading it now, on day. With wanted it is then recorded as being read instead of on the want list",
        ),
      day: z.iso
        .date()
        .optional()
        .describe(
          "YYYY-MM-DD in the person's own calendar, needed with borrowed (the day it was borrowed) and with startReading (the day they start); with both, it is the day of both. If it was borrowed on one day and started on another, leave startReading out and then call set_reading_status with reading and that day. Never guess it; ask",
        ),
      differentFrom: differentFrom("books"),
    })
    .superRefine((input, ctx) => {
      const refuse = (path: string, message: string) =>
        ctx.addIssue({ code: "custom", path: [path], message });
      if (input.title === undefined && input.isbn === undefined) {
        refuse("title", "give a title or an isbn");
      }
      refuseStray(ctx, input, {
        borrowed: input.as === "borrowed",
        printed: input.as === "owned",
      });
      if (
        input.day !== undefined &&
        input.as !== "borrowed" &&
        !input.startReading
      ) {
        refuse("day", "goes only with borrowed or startReading");
      }
    }),
  writes: true,
  async run({ api }, input) {
    const { as, day, dueOn, person, newPerson, startReading } = input;
    if ((as === "borrowed" || startReading) && day === undefined) {
      throw dayNeeded();
    }
    if (as === "borrowed" && day !== undefined) assertDueAfter(day, dueOn);
    const isbn = input.isbn === undefined ? undefined : isbn13Of(input.isbn);
    await assertPlace(api, input.locationId);
    if (isbn) {
      const item = await withIsbn(api, isbn);
      if (item) return knownIsbn(item, as, startReading);
    }

    const candidate =
      input.title === undefined && isbn ? await lookUp(api, isbn) : undefined;
    const found = candidate && fromCandidate(candidate);
    const book = {
      ...found,
      // Without a lookup there is a title, or the input was refused.
      title: input.title ?? found?.title ?? "",
      authors: input.authors ?? found?.authors,
      pageCount: input.pageCount ?? found?.pageCount,
      publishedYear: input.publishedYear ?? found?.publishedYear,
      language: input.language ?? found?.language,
      isbns: isbn ? [isbn] : [],
    };

    // Two ISBNs of one book may be added side by side.
    const turn = `mcp:add:${comparable(book.title)}`;
    const added = await inTurn(turn, async () => {
      const same = (
        await sameBooks(api, book.title, book.authors ?? [])
      ).filter((item) => !input.differentFrom.includes(item.book.id));
      if (same.length) {
        return {
          ask: asks(
            "maybe_known",
            `Hootshelf already has ${same.length > 1 ? "books" : "a book"} that may be this one (in books). Nothing was changed. If one of them is the book meant, or the one you have just added, do not add it again. ${insteadOf(as, startReading)}${isbn && as !== "wanted" ? " add_to_book takes the isbn too, so that this edition is remembered." : ""} Only if the person says it is a different book, call add_book again with differentFrom listing the ids of all books named here as well as those already in differentFrom.`,
            { books: same.map(bookWith) },
          ),
        };
      }

      let contact: { id: string } | { name: string } | undefined;
      if (person !== undefined) {
        const found = await findPerson(api, person, newPerson);
        if ("ask" in found) return found;
        contact = found.contact;
      }

      const format = input.format ?? candidate?.format ?? undefined;
      const first = {
        owned: { copy: { locationId: input.locationId, format } },
        borrowed: {
          borrowedFrom: contact,
          borrowedOn: day,
          borrowedDueOn: dueOn,
        },
        wanted: { wantToRead: true },
      }[as];
      try {
        const created = await unwrap(
          api.books.$post({
            json: {
              ...book,
              ...first,
              startedOn: startReading ? day : undefined,
            },
          }),
        );
        return { created, contact };
      } catch (error) {
        if (!(error instanceof Refusal) || error.code !== "isbn_taken") {
          throw error;
        }
        // Added since the question above.
        const item = isbn && (await withIsbn(api, isbn));
        if (!item) throw error;
        return { ask: knownIsbn(item, as, startReading) };
      }
    });
    if ("ask" in added) return added.ask;
    const { created, contact } = added;

    const notes: string[] = [];
    let lender: object | undefined;
    if (as === "borrowed") {
      const [loan] = (
        await after(
          "The book was added, but its loan could not be read",
          unwrap(api.loans.borrowed.$get({ query: { bookId: created.id } })),
        )
      ).items;
      if (loan) {
        lender = borrowedFrom(loan);
        if (newPerson && contact && "id" in contact) {
          notes.push(knownAlready(loan.contact.name));
        }
      }
    }
    const series = candidate?.series;
    const unknownSeries = series && !series.id ? series : undefined;
    if (unknownSeries) {
      notes.push(
        "The catalogue names a series that the library does not have (in outsideText), so no series was set.",
      );
    }
    if (as === "wanted" && startReading) {
      notes.push(
        "It is recorded as being read, not on the want list. The library has no copy of it.",
      );
    }
    const [copy] = created.copies;
    return {
      done: true,
      book: { id: created.id, title: created.title, authors: created.authors },
      copy: copy ? copyLine(copy) : undefined,
      borrowedFrom: lender,
      reading: startReading
        ? { status: "reading", startedOn: day }
        : as === "wanted"
          ? { status: "want" }
          : undefined,
      fromCatalogue: candidate && takenFrom(created, input, candidate, as),
      outsideText: unknownSeries && {
        series: {
          name: cut(unknownSeries.name, 200),
          position: unknownSeries.position ?? undefined,
        },
      },
      notes,
    };
  },
});

export const addToBook = defineTool({
  name: "add_to_book",
  description:
    "Adds to a book Hootshelf already has: one more printed copy of the household's, or a loan of it borrowed from someone. An isbn of the edition is stored with the book as well; one that another book has is refused. When the answer is done: false, nothing was changed; do what it says.",
  input: z
    .strictObject({
      bookId,
      as: z
        .enum(["copy", "borrowed"])
        .describe(
          "copy: one more printed copy of the household's; borrowed: borrowed from someone",
        ),
      ...ownership,
      day: z.iso
        .date()
        .optional()
        .describe(
          "Needed with borrowed: the day it was borrowed, YYYY-MM-DD in the person's own calendar. Never guess it; ask",
        ),
      isbn: z
        .string()
        .optional()
        .describe("ISBN-10 or ISBN-13 of this edition, if the person named it"),
      differentFrom: differentFrom("copies"),
    })
    .superRefine((input, ctx) => {
      const borrowed = input.as === "borrowed";
      const refuse = (path: string, message: string) =>
        ctx.addIssue({ code: "custom", path: [path], message });
      refuseStray(ctx, input, { borrowed, printed: !borrowed });
      if (!borrowed && input.day !== undefined) {
        refuse("day", "goes only with borrowed");
      }
      if (borrowed && input.differentFrom.length) {
        refuse("differentFrom", "goes only with copy");
      }
    }),
  writes: true,
  async run({ api }, input) {
    const { bookId, day, dueOn, person, newPerson, locationId, format } = input;
    const borrowed = input.as === "borrowed";
    if (borrowed && day === undefined) throw dayNeeded();
    if (day !== undefined) assertDueAfter(day, dueOn);
    const isbn = input.isbn === undefined ? undefined : isbn13Of(input.isbn);
    const param = { id: bookId };
    const book = await unwrap(api.books[":id"].$get({ param }));
    const isbns = extraIsbns(
      { book: { id: bookId, isbns: book.isbns } },
      isbn ?? null,
    );
    if (isbns && isbn) {
      const other = await withIsbn(api, isbn);
      if (other) {
        throw new Refusal(
          "isbn_taken",
          `Nothing was changed: that ISBN is the one of another book, ${JSON.stringify(other.book.title)} (id in book). Ask which book is meant, or leave isbn out`,
          { book: knownLine(other) },
        );
      }
    }

    let contact: { id: string } | { name: string } | undefined;
    if (borrowed && person !== undefined) {
      const open = await unwrap(
        api.loans.borrowed.$get({ query: { bookId, limit: "100" } }),
      );
      const theirs = open.items.find(
        (loan) => fold(loan.contact.name) === fold(person),
      );
      if (theirs) {
        throw new Refusal(
          "already_borrowed",
          `Nothing was changed: this book is recorded as borrowed from ${theirs.contact.name} since ${theirs.startedOn} already, perhaps by an earlier call of yours. If it was given back in between, record that with return_book (direction borrowed) first and then call again`,
          { since: theirs.startedOn },
        );
      }
      const found = await findPerson(api, person, newPerson);
      if ("ask" in found) return found.ask;
      contact = found.contact;
    } else {
      await assertPlace(api, locationId);
      const alike = book.copies.filter(
        (copy) =>
          (format === undefined || copy.format === format) &&
          copy.location?.id === locationId &&
          !input.differentFrom.includes(copy.id),
      );
      if (alike.length) {
        return asks(
          "maybe_known_copy",
          "The book already has a printed copy in this place that may be of this format (in copies). Nothing was changed. It may be the one you have just added. Only if the person says they have one more, call add_to_book again with differentFrom listing the ids of all copies named here as well as those already in differentFrom.",
          { copies: alike.map(copyLine) },
        );
      }
    }

    if (isbns) {
      await unwrap(api.books[":id"].$patch({ param, json: { isbns } }));
    }
    /** The second write: its refusal still tells of the stored ISBN. */
    const then = <T>(write: Promise<T>) =>
      isbns
        ? after("The ISBN was stored, but nothing was added", write)
        : write;

    const added: { copy?: object; borrowedFrom?: object } = {};
    const notes: string[] = [];
    if (contact && day !== undefined) {
      const loan = await then(
        unwrap(
          api.loans.borrowed.$post({
            json: { bookId, contact, startedOn: day, dueOn },
          }),
        ),
      );
      added.borrowedFrom = borrowedFrom(loan);
      if (newPerson && "id" in contact) {
        notes.push(knownAlready(loan.contact.name));
      }
    } else {
      const changed = await then(
        unwrap(
          api.books[":id"].copies.$post({
            param,
            json: { locationId, format },
          }),
        ),
      );
      const copy = changed.copies.find(
        (now) => !book.copies.some((before) => before.id === now.id),
      );
      added.copy = copy && copyLine(copy);
    }
    if (isbn && !isbns) notes.push("The book had that ISBN already.");
    return {
      done: true,
      book: { id: book.id, title: book.title, authors: book.authors },
      ...added,
      isbnStored: isbns ? isbn : undefined,
      notes,
    };
  },
});
