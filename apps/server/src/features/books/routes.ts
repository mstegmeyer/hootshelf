import { createRoute, z } from "@hono/zod-openapi";
import {
  maxBookBatch,
  maxDuration,
  maxPages,
  normalizeIsbn,
} from "@hootshelf/core";
import { compress } from "hono/compress";
import { limitBody } from "../../api/body-limit.ts";
import { ApiError } from "../../api/errors.ts";
import {
  binary,
  catalogueErrors,
  errors,
  fileErrors,
  json,
} from "../../api/openapi.ts";
import { PaginationQuery, page } from "../../api/pagination.ts";
import { createRouter } from "../../api/router.ts";
import { bookFormats, fileFormats, readingStatuses } from "../../db/schema.ts";
import { keyNotAllowed } from "../api-keys/limits.ts";
import { resolveCatalogues } from "../catalogues/service.ts";
import { ContactInput } from "../contacts/routes.ts";
import { requireRoom } from "../demo/limits.ts";
import { GenreRef } from "../genres/routes.ts";
import { sourceNames } from "../metadata/source.ts";
import { SeriesRef } from "../series/routes.ts";
import { attachUpload } from "../uploads/service.ts";
import { addBook } from "./add.ts";
import { compareWithCatalogue } from "./compare.ts";
import {
  addCopy,
  moveCopies,
  moveCopiesBack,
  removeCopy,
  updateCopy,
} from "./copies.ts";
import { readCover, removeCover } from "./covers.ts";
import { getBook } from "./detail.ts";
import { editBook, replaceCover } from "./edit.ts";
import { findKnown } from "./known.ts";
import {
  libraryFacets,
  libraryShelves,
  librarySummary,
  listLanguages,
  listLibrary,
  maxSuggestions,
  suggestBooks,
} from "./library.ts";
import { bookLimits } from "./limits.ts";
import { chooseCover, lookUpCover, refreshFromCatalogue } from "./refresh.ts";
import { removeBooks } from "./remove.ts";
import { setGenre, setGenreBack } from "./service.ts";

const maxCoverBytes = 10 * 1024 * 1024;
/** Room in a cover's request for the multipart boundaries and headers. */
const multipartAllowance = 64 * 1024;
const coverTooLarge = () =>
  new ApiError(
    413,
    "file_too_large",
    `Images can be up to ${maxCoverBytes / 1024 / 1024} MB`,
  );

const Isbn = z
  .string()
  .transform((value, ctx) => {
    const isbn = normalizeIsbn(value);
    if (isbn) return isbn;
    ctx.addIssue({
      code: "custom",
      message: `Invalid ISBN: ${value}`,
      params: { code: "invalid_isbn" },
    });
    return z.NEVER;
  })
  .openapi({
    description: "ISBN-10 or ISBN-13, hyphens allowed; stored as ISBN-13",
  });

const Text = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((value) => value || null)
    .nullable()
    .optional();

export const BookFields = z.object({
  title: z.string().trim().min(1).max(bookLimits.title),
  subtitle: Text(bookLimits.subtitle),
  authors: z
    .array(z.string().trim().min(1).max(bookLimits.authors.length))
    .max(bookLimits.authors.count)
    .optional(),
  narrators: z
    .array(z.string().trim().min(1).max(bookLimits.narrators.length))
    .max(bookLimits.narrators.count)
    .optional(),
  description: Text(bookLimits.description),
  pageCount: z.number().int().min(1).max(maxPages).nullable().optional(),
  duration: z
    .number()
    .int()
    .min(1)
    .max(maxDuration)
    .nullable()
    .optional()
    .openapi({ description: "Length of the audiobook in milliseconds" }),
  publishedYear: z.number().int().min(0).max(9999).nullable().optional(),
  language: Text(bookLimits.language),
  genreId: z.string().nullable().optional(),
  seriesId: z.string().nullable().optional(),
  seriesName: z
    .string()
    .trim()
    .min(1)
    .max(bookLimits.seriesName)
    .optional()
    .openapi({
      description:
        "Alternative to `seriesId`: finds a series with the same name (ignoring case and accents) or creates it",
    }),
  seriesPosition: z.number().min(0).max(10_000).nullable().optional().openapi({
    description:
      "Position in the series (decimals such as `1.5` allowed); cleared when `seriesId` is null",
  }),
  isbns: z.array(Isbn).max(20).optional(),
});

const notBothSeries = (input: {
  seriesId?: string | null;
  seriesName?: string;
}) => input.seriesId === undefined || input.seriesName === undefined;

const seriesConflict = {
  message: "Give either seriesId or seriesName, not both",
  path: ["seriesName"],
};

const SortAs = z.string().trim().max(200).optional().openapi({
  description:
    "How the book sorts by author, e.g. `Eco, Umberto`; guessed from the first author when empty",
});

const CopyFields = z.object({
  locationId: z.string().nullable().optional(),
  format: z.enum(bookFormats).nullable().optional(),
  note: Text(500),
});

const ReadingSummary = z.object({
  status: z.enum(readingStatuses),
  progress: z.number().int().nullable(),
});

/** Which file a person saw: one stored in its place keeps the id. */
const SeenFile = z.object({ id: z.string(), createdAt: z.number().int() });

const LibraryItem = z
  .object({
    id: z.string(),
    title: z.string(),
    authors: z.array(z.string()),
    language: z.string().nullable(),
    isbns: z.array(z.string()),
    pageCount: z.number().int().nullable(),
    duration: z
      .number()
      .int()
      .nullable()
      .openapi({ description: "Length of the audiobook in milliseconds" }),
    coverUrl: z.string().nullable(),
    thumbnailUrl: z.string().nullable(),
    copyCount: z.number().int(),
    copyIds: z.array(z.string()),
    files: z.array(SeenFile).openapi({
      description: "The book's e-books and audiobook, one per format",
    }),
    ebook: z.boolean().openapi({ description: "The book has an EPUB or PDF" }),
    audiobook: z
      .boolean()
      .openapi({ description: "The book has an audiobook" }),
    genre: GenreRef.nullable(),
    series: SeriesRef.nullable(),
    availability: z.enum(["shelf", "lent"]).openapi({
      description:
        "`lent` when the household has copies and every one is lent out",
    }),
    hasLentCopy: z.boolean().openapi({
      description: "At least one of the household's copies is lent out",
    }),
    locationPath: z.array(z.string()).openapi({
      description: "Where the first available copy is; empty if not placed",
    }),
    lentTo: z.string().nullable().openapi({
      description: "Who has the first copy when every copy is lent out",
    }),
    reading: ReadingSummary.nullable().openapi({
      description: "The signed-in user's current reading of the book",
    }),
  })
  .openapi("LibraryItem");

const Copy = z
  .object({
    id: z.string(),
    format: z.enum(bookFormats).nullable(),
    note: z.string().nullable(),
    location: z
      .object({ id: z.string(), path: z.array(z.string()) })
      .nullable(),
    loan: z
      .object({ contactName: z.string(), startedOn: z.string() })
      .nullable(),
  })
  .openapi("Copy");

/** A book of the library that a lookup's result may be; see `createMatcher`. */
export const BookMatch = z
  .object({
    book: z.object({
      id: z.string(),
      title: z.string(),
      authors: z.array(z.string()),
      isbns: z.array(z.string()).openapi({
        description:
          "Send them with a new one as `isbns` to `PATCH /books/{id}` to give the book another ISBN",
      }),
      coverUrl: z.string().nullable(),
      thumbnailUrl: z.string().nullable(),
    }),
    reason: z.enum(["isbn", "title_author"]).openapi({
      description:
        "`isbn`: the book has the ISBN, so a new book cannot take it; `title_author`: same title and first author, e.g. another edition, or another volume when brackets follow one of the titles; a title that differs otherwise has the subtitle in it",
    }),
    copies: z.array(Copy).openapi({ description: "The household's copies" }),
    files: z
      .array(z.object({ id: z.string(), format: z.enum(fileFormats) }))
      .openapi({
        description:
          "The book's e-books and audiobook, one per format; `POST /books/{id}/files` replaces one only with `replace`",
      }),
    borrowed: z
      .object({
        id: z.string(),
        contactName: z.string(),
        startedOn: z.string(),
      })
      .nullable()
      .openapi({ description: "The loan of the book borrowed from someone" }),
    reading: z
      .object({ id: z.string(), status: z.enum(readingStatuses) })
      .nullable()
      .openapi({
        description:
          "The signed-in user's current read-through; send it as `ifCurrent` when setting the status",
      }),
  })
  .openapi("BookMatch");

const KnownBook = BookMatch.omit({ reason: true })
  .extend({
    match: z.enum(["isbn", "title_author", "text"]).openapi({
      description:
        "`isbn` and `title_author` as the `reason` of a `BookMatch`; `text`: found by `q`",
    }),
    inLibrary: z.boolean().openapi({
      description: "The household owns it, with at least one copy or file",
    }),
  })
  .openapi("KnownBook");

const KnownQuery = z
  .object({
    q: z.string().trim().min(1).optional().openapi({
      description: "A search, as `q` of `GET /books`",
    }),
    title: z.string().trim().min(1).optional(),
    author: z
      .union([z.string(), z.array(z.string())])
      .optional()
      .openapi({
        type: "array",
        items: { type: "string" },
        description: "The authors that go with `title`, the first one first",
      }),
    subtitle: z.string().trim().min(1).optional().openapi({
      description:
        "Goes with `title`: also finds a book whose title has this subtitle in it",
    }),
    isbn: Isbn.optional(),
  })
  .refine(
    ({ q, title, author, subtitle, isbn }) =>
      q === undefined
        ? title !== undefined || isbn !== undefined
        : [title, author, subtitle, isbn].every((it) => it === undefined),
    { message: "Give either q, or title and/or isbn" },
  );

const BookFile = z
  .object({
    id: z.string(),
    format: z.enum(fileFormats),
    size: z.number().int(),
    url: z.string().nullable().openapi({
      description:
        "Where to download an e-book; null for an audiobook, whose tracks `GET /files/{fileId}/tracks` lists",
    }),
    path: z.string().openapi({
      description:
        "Where the file is in the e-book folder, or the audiobook in the audiobook folder: its only file, or the folder with its files",
    }),
    isProtected: z.boolean().openapi({
      description: "Copy-protected (DRM): nothing is written into the file",
    }),
    missing: z.boolean().openapi({
      description:
        "The file is no longer in its folder; for an audiobook, a track is gone",
    }),
    duration: z.number().int().nullable().openapi({
      description: "Length of an audiobook in milliseconds; null for e-books",
    }),
    tracks: z.number().int().nullable().openapi({
      description: "Number of tracks of an audiobook; null for e-books",
    }),
    createdAt: z.number().int().openapi({
      description:
        "When the file was stored; a file that replaces it keeps the id and gets a new `createdAt`",
    }),
  })
  .openapi("BookFile");

const SeriesBook = z
  .object({
    id: z.string(),
    title: z.string(),
    position: z.number().nullable(),
    inLibrary: z.boolean(),
    myStatus: z.enum(readingStatuses).nullable(),
  })
  .openapi("SeriesBook");

const BookSeries = SeriesRef.extend({
  books: z.array(SeriesBook),
}).openapi("BookSeries");

const Book = z
  .object({
    id: z.string(),
    title: z.string(),
    subtitle: z.string().nullable(),
    authors: z.array(z.string()),
    narrators: z.array(z.string()),
    sortAs: z.string().openapi({
      description: "How the book sorts by author, e.g. `Eco, Umberto`",
    }),
    description: z.string().nullable(),
    pageCount: z.number().int().nullable(),
    duration: z
      .number()
      .int()
      .nullable()
      .openapi({ description: "Length of the audiobook in milliseconds" }),
    publishedYear: z.number().int().nullable(),
    language: z.string().nullable(),
    genre: GenreRef.nullable(),
    series: BookSeries.nullable(),
    isbns: z.array(z.string()),
    coverUrl: z.string().nullable(),
    thumbnailUrl: z.string().nullable(),
    sources: z.array(z.string()),
    createdAt: z.number().int(),
    createdBy: z.object({ id: z.string(), name: z.string() }).nullable(),
    copies: z.array(Copy),
    files: z.array(BookFile).openapi({
      description:
        "The book's e-books and audiobook, one per format; an audiobook has the format `audio`",
    }),
  })
  .openapi("Book");

export const libraryFilters = {
  q: z.string().optional(),
  locationId: z.string().optional().openapi({
    description:
      "Only books with a copy here or in a location inside, or `none` for books with a copy in no location",
  }),
  availability: z.enum(["shelf", "lent"]).optional().openapi({
    description:
      "As the items' `availability`: `lent` when the book has copies and every one is lent out, `shelf` otherwise, also for a book owned only as a file",
  }),
  format: z.enum(["print", "ebook", "audiobook"]).optional().openapi({
    description:
      "`print`: with a copy; `ebook`: with an EPUB or PDF; `audiobook`: with an audiobook",
  }),
  reading: z
    .enum([...readingStatuses, "none"])
    .optional()
    .openapi({
      description: "The signed-in user's current reading status",
    }),
  genre: z.string().optional().openapi({
    description: "A genre's id, or `none` for books without a genre",
  }),
  narrator: z.string().optional().openapi({
    description: "A narrator's name: only books that list it, as written",
  }),
  series: z.string().optional().openapi({
    description:
      "A series's id; books sort by their position in the series unless `sort` is given",
  }),
  missing: z.enum(["cover", "isbn"]).optional().openapi({
    description: "`cover`: without a cover; `isbn`: without an ISBN",
  }),
};

const librarySort = z.enum(["added", "title", "author"]).optional();

const LibraryQuery = PaginationQuery.extend({
  ...libraryFilters,
  sort: librarySort,
});

const Facet = z
  .object({
    any: z
      .number()
      .int()
      .openapi({ description: "Books with this filter cleared" }),
    options: z
      .array(z.object({ value: z.string(), count: z.number().int() }))
      .openapi({ description: "The values that have books, ordered by value" }),
  })
  .openapi("Facet");

const LibraryFacets = z
  .object({
    location: Facet.openapi({
      description:
        "Values are `locationId`s; a location counts the books inside it too",
    }),
    genre: Facet,
    format: Facet,
    reading: Facet,
    series: Facet,
    narrator: Facet.openapi({ description: "Values are narrators' names" }),
  })
  .openapi("LibraryFacets");

const LibraryShelves = z
  .object({
    books: z
      .array(
        z.object({
          id: z.string(),
          title: z.string(),
          authors: z.array(z.string()),
          pageCount: z.number().int().nullable(),
          duration: z.number().int().nullable().openapi({
            description: "Length of the audiobook in milliseconds",
          }),
          thumbnailUrl: z.string().nullable(),
        }),
      )
      .openapi({ description: "Each matching book once, sorted" }),
    copies: z
      .array(
        z.object({
          id: z.string(),
          bookId: z.string(),
          locationId: z.string().nullable().openapi({
            description:
              "Where the copy stands, or comes back to while it is lent out; null if not placed",
          }),
          lent: z
            .object({
              loanId: z.string(),
              name: z.string().openapi({ description: "Who has the copy" }),
              dueOn: z.string().nullable().openapi({
                description: "The day the copy should be back by",
              }),
            })
            .nullable(),
        }),
      )
      .openapi({ description: "Every copy of the books, the oldest first" }),
    files: z
      .array(
        SeenFile.extend({
          bookId: z.string(),
          format: z.enum(fileFormats),
        }),
      )
      .openapi({ description: "Every e-book and audiobook of the books" }),
  })
  .openapi("LibraryShelves");

const BookIds = z.array(z.string()).min(1).max(maxBookBatch);

const FormerPlace = z.object({
  copyId: z.string(),
  locationId: z.string().nullable(),
});

const FormerGenre = z.object({
  bookId: z.string(),
  genreId: z.string().nullable(),
});

const BookParams = z.object({ id: z.string() });

const Differing = BookFields.pick({
  title: true,
  subtitle: true,
  authors: true,
  description: true,
  pageCount: true,
  publishedYear: true,
  language: true,
  genreId: true,
})
  .partial()
  .openapi("Differing");
const CopyParams = z.object({ id: z.string(), copyId: z.string() });

export const booksRoutes = createRouter()
  .openapi(
    createRoute({
      method: "get",
      path: "/",
      tags: ["Books"],
      summary: "List the library",
      description:
        "Books the household owns, with at least one copy or file (e-book or audiobook), filtered and sorted.",
      request: { query: LibraryQuery },
      responses: {
        200: json(
          page(LibraryItem),
          "A page of books and the number of all matches",
        ),
        ...errors,
      },
    }),
    (c) =>
      c.json(listLibrary(c.var.db, c.var.user.id, c.req.valid("query")), 200),
  )
  .openapi(
    createRoute({
      method: "get",
      path: "/facets",
      tags: ["Books"],
      summary: "Count the library's filter values",
      description:
        "Takes the search and filters of `GET /books`. Each filter's counts apply the search and every other filter, but not the filter itself.",
      request: {
        query: z.object({
          ...libraryFilters,
          without: z
            .string()
            .transform((ids) => ids.split(","))
            .optional()
            .openapi({
              type: "string",
              description:
                "Ids of books to leave out, separated by commas, such as those a client is about to remove",
            }),
        }),
      },
      responses: {
        200: json(LibraryFacets, "Books per filter value"),
        ...errors,
      },
    }),
    (c) =>
      c.json(libraryFacets(c.var.db, c.var.user.id, c.req.valid("query")), 200),
  )
  .openapi(
    createRoute({
      method: "get",
      path: "/shelves",
      tags: ["Books"],
      summary: "Tell where every copy stands",
      description:
        "Takes the search, filters and sort of `GET /books` and answers all matching books at once, about 1.5 MB for 3000 books before compression. A matching book comes with every copy and file it has, also those outside the location or format asked for.",
      middleware: [compress({ encoding: "gzip" })] as const,
      request: { query: z.object({ ...libraryFilters, sort: librarySort }) },
      responses: {
        200: json(LibraryShelves, "The books, their copies and their files"),
        ...errors,
      },
    }),
    (c) =>
      c.json(
        libraryShelves(c.var.db, c.var.user.id, c.req.valid("query")),
        200,
      ),
  )
  .openapi(
    createRoute({
      method: "get",
      path: "/languages",
      tags: ["Books"],
      summary: "List the books' languages",
      description: "Every language that a book has, by its code.",
      responses: {
        200: json(
          z.object({
            items: z.array(
              z.object({ code: z.string(), bookCount: z.number().int() }),
            ),
          }),
          "The languages with their numbers of books",
        ),
        ...errors,
      },
    }),
    (c) => c.json({ items: listLanguages(c.var.db) }, 200),
  )
  .openapi(
    createRoute({
      method: "get",
      path: "/summary",
      tags: ["Books"],
      summary: "Library figures",
      responses: {
        200: json(
          z.object({
            books: z.number().int(),
            known: z.number().int(),
            locations: z.number().int(),
            lentOut: z.number().int(),
          }),
          "Owned books, all books the household knows (also borrowed, wished for and read ones), top-level locations and copies lent out",
        ),
        ...errors,
      },
    }),
    (c) => c.json(librarySummary(c.var.db), 200),
  )
  .openapi(
    createRoute({
      method: "get",
      path: "/suggestions",
      tags: ["Books"],
      summary: "Suggest books close to a search",
      description: `Books the household owns whose title, authors or narrators come close to \`q\`, for a library search with a typo: every word of three or more letters must be near a word of the book's title, authors or narrators (exactly for three letters, one edit for four to seven, two for eight or more; the last word may also be the start of one), in any order. Best first, at most ${maxSuggestions}; books that \`GET /books\` finds with \`q\` are left out.`,
      request: {
        query: z.object({
          q: z.string().openapi({ description: "The search" }),
        }),
      },
      responses: {
        200: json(
          z.object({ items: z.array(LibraryItem) }),
          "The close books, best first",
        ),
        ...errors,
      },
    }),
    (c) =>
      c.json(
        suggestBooks(c.var.db, c.var.user.id, c.req.valid("query").q),
        200,
      ),
  )
  .openapi(
    createRoute({
      method: "get",
      path: "/known",
      tags: ["Books"],
      summary: "Find the books the household knows",
      description:
        "Also finds books the household does not own, which `GET /books` leaves out. Give either `q`, or `title` and/or `isbn`; `author` and `subtitle` go with them. `q` searches the books the household owns or has borrowed now and those the signed-in user has a reading of, those the library does not own first. `title` and `isbn` look at every book: the one with the ISBN first, then those with the same title and first author, ignoring case, accents, punctuation, spacing, the order of the author's names, brackets after one of the titles and a subtitle that only one of the titles has in it; `title` without `author` only finds books without an author. At most 20.",
      request: { query: KnownQuery },
      responses: {
        200: json(z.object({ items: z.array(KnownBook) }), "The books found"),
        ...errors,
      },
    }),
    (c) => {
      const {
        q,
        title = "",
        subtitle,
        author = [],
        isbn,
      } = c.req.valid("query");
      const wanted =
        q === undefined
          ? {
              title,
              subtitle,
              authors: [author].flat(),
              isbns: isbn ? [isbn] : [],
            }
          : { q };
      return c.json({ items: findKnown(c.var.db, c.var.user.id, wanted) }, 200);
    },
  )
  .openapi(
    createRoute({
      method: "post",
      path: "/",
      tags: ["Books"],
      summary: "Add a book",
      description: `Always creates a new book, with exactly one first ownership, since a book without one would be in no list: \`copy\` (in the library), \`borrowedFrom\` (a borrowed loan from \`borrowedOn\`, which is then needed, due back by the optional \`borrowedDueOn\`, no copy), \`wantToRead\` (the signed-in user's reading list, no copy) or \`upload\` (the id of an upload, \`POST /uploads\`, whose e-book or audiobook becomes the book's file; one that is not complete gives 409 \`upload_incomplete\`, and the upload is deleted once the file is the book's). An empty or missing \`sortAs\` sorts the book by a guess from its first author's name. \`coverUrl\` and \`sources\` come from a metadata lookup; a cover that cannot be downloaded is skipped, and a book without a cover takes the one the upload brings. \`startedOn\`, the reader's today, gives the book the status \`reading\` from that day; a day later than the UTC date plus one day is refused with 400 \`day_in_future\`.

To add to a book the library has, first find it: \`GET /metadata/isbn/{isbn}\`, \`GET /metadata/search\` and \`GET /uploads/{id}\` give each result's \`matches\`. Then use that book's own routes: \`POST /books/{id}/copies\`, \`POST /books/{id}/files\`, \`POST /loans/borrowed\` with \`bookId\`, \`PUT /reading/books/{bookId}\` (with the match's \`reading\` as \`ifCurrent\`, so that a status set meanwhile stays as it is), and \`PATCH /books/{id}\` with \`isbns\` for another ISBN of it.

An ISBN that is not valid gives 400 \`invalid_isbn\`. An ISBN that belongs to a book already, for instance one added since the lookup, is refused with 409 \`isbn_taken\` and that book's id as \`error.bookId\`.`,
      request: {
        body: {
          required: true,
          content: {
            "application/json": {
              schema: BookFields.extend({
                id: z.uuid().optional().openapi({
                  description:
                    "The new book's id: sent again, after its answer was lost, the request answers with that book as it is and changes nothing",
                }),
                sortAs: SortAs,
                copy: CopyFields.optional(),
                borrowedFrom: ContactInput.optional(),
                borrowedOn: z.iso.date().optional(),
                borrowedDueOn: z.iso.date().nullable().optional().openapi({
                  description:
                    "The day the borrowed book goes back by, not before `borrowedOn` (400 `due_before_start`)",
                }),
                wantToRead: z.boolean().optional(),
                startedOn: z.iso.date().optional().openapi({
                  description:
                    "Starts the signed-in user's reading of the book on this day, with any first ownership",
                }),
                upload: z.string().optional(),
                coverUrl: z.url().max(2000).optional(),
                sources: z.array(z.enum(sourceNames)).optional(),
              })
                .refine(notBothSeries, seriesConflict)
                .refine(
                  (input) =>
                    [
                      input.copy,
                      input.borrowedFrom,
                      input.wantToRead,
                      input.upload,
                    ].filter(Boolean).length === 1,
                  "Give exactly one of copy, borrowedFrom, wantToRead and upload",
                )
                .refine((input) => !input.borrowedFrom || input.borrowedOn, {
                  message: "Needed with borrowedFrom",
                  path: ["borrowedOn"],
                }),
            },
          },
        },
      },
      responses: {
        201: json(Book, "The new book"),
        ...errors,
      },
    }),
    async (c) => {
      const bookId = await addBook(c.var, c.var.user.id, c.req.valid("json"));
      return c.json(getBook(c.var.db, c.var.paths, bookId, c.var.user.id), 201);
    },
  )
  // Several books at once; registered before the routes of one book.
  .openapi(
    createRoute({
      method: "post",
      path: "/move-copies",
      tags: ["Books"],
      summary: "Move the copies of several books",
      description:
        "Moves every copy of the books to `to` (null: no location), lent copies too, since their location is where they come back to. With `from`, only the copies in that location or a location inside it move. `moved` counts the copies moved; `skipped` lists the books without such a copy, e.g. one owned only as an e-book or audiobook. An unknown book or location gives 404 `not_found`, and nothing moves then.",
      request: {
        body: {
          required: true,
          content: {
            "application/json": {
              schema: z.object({
                bookIds: BookIds,
                from: z.string().optional(),
                to: z.string().nullable(),
              }),
            },
          },
        },
      },
      responses: {
        200: json(
          z.object({
            moved: z.number().int(),
            skipped: z.array(z.string()),
            before: z.array(FormerPlace).openapi({
              description:
                "Where each copy that now stands elsewhere was, for `/books/move-copies/back`",
            }),
          }),
          "The copies moved",
        ),
        ...errors,
      },
    }),
    (c) => c.json(moveCopies(c.var.db, c.req.valid("json")), 200),
  )
  .openapi(
    createRoute({
      method: "post",
      path: "/move-copies/back",
      tags: ["Books"],
      summary: "Take a move of several books back",
      description:
        "Returns each copy of `items` that still stands at `from` (the `to` of the move) to its `locationId`. A copy that stands at its `locationId` already counts as moved. `skipped` counts the items left as they are: the copy moved on since or is gone, or its former place is gone. An unknown `from` moves nothing.",
      request: {
        body: {
          required: true,
          content: {
            "application/json": {
              schema: z.object({
                items: z.array(FormerPlace).min(1).max(maxBookBatch),
                from: z.string().nullable(),
              }),
            },
          },
        },
      },
      responses: {
        200: json(
          z.object({ moved: z.number().int(), skipped: z.number().int() }),
          "The copies moved back",
        ),
        ...errors,
      },
    }),
    (c) => c.json(moveCopiesBack(c.var.db, c.req.valid("json")), 200),
  )
  .openapi(
    createRoute({
      method: "post",
      path: "/genre",
      tags: ["Books"],
      summary: "Set the genre of several books",
      description:
        "Gives every one of the books the genre `genreId` (null: none). `changed` counts the books whose genre was another. An unknown book or genre gives 404 `not_found`, and nothing changes then.",
      request: {
        body: {
          required: true,
          content: {
            "application/json": {
              schema: z.object({
                bookIds: BookIds,
                genreId: z.string().nullable(),
              }),
            },
          },
        },
      },
      responses: {
        200: json(
          z.object({
            changed: z.number().int(),
            before: z.array(FormerGenre).openapi({
              description:
                "The former genre of each book changed, for `/books/genre/back`",
            }),
          }),
          "The genre is set",
        ),
        ...errors,
      },
    }),
    (c) => c.json(setGenre(c.var.db, c.req.valid("json")), 200),
  )
  .openapi(
    createRoute({
      method: "post",
      path: "/genre/back",
      tags: ["Books"],
      summary: "Take a change of genre back",
      description:
        "Gives each book of `items` that still has the genre `from` its `genreId` again. A book that has its `genreId` already counts as changed. `skipped` counts the items left as they are: the book was changed since or is gone, or its former genre is gone.",
      request: {
        body: {
          required: true,
          content: {
            "application/json": {
              schema: z.object({
                items: z.array(FormerGenre).min(1).max(maxBookBatch),
                from: z.string().nullable(),
              }),
            },
          },
        },
      },
      responses: {
        200: json(
          z.object({ changed: z.number().int(), skipped: z.number().int() }),
          "The former genres are set",
        ),
        ...errors,
      },
    }),
    (c) => c.json(setGenreBack(c.var.db, c.req.valid("json")), 200),
  )
  .openapi(
    createRoute({
      method: "post",
      path: "/remove",
      tags: ["Books"],
      summary: "Remove several books from the library",
      description:
        "Removes every copy and every file (e-book or audiobook) of the books. A book that nobody has read or borrowed is deleted then; one with reading or loan records stays in those histories, listed in `kept`. `removed` counts the books deleted. A copy that is lent out gives 409 `copy_lent` with that book's id as `error.bookId`, and nothing is removed then. A book that does not exist (any more) counts as removed, so a request sent again after a lost answer succeeds. With `only`, just those copies and files are removed, a file only while its `createdAt` is still the one sent; a book that has others by then stays in the library with them, listed in `kept` too. `inLibrary` lists the books of `kept` that still have a copy or a file, and not only histories.",
      request: {
        body: {
          required: true,
          content: {
            "application/json": {
              schema: z.object({
                bookIds: BookIds,
                only: z
                  .object({
                    copyIds: z.array(z.string()),
                    files: z.array(SeenFile),
                  })
                  .optional()
                  .openapi({
                    description:
                      "The copies and files the person was asked about, so that what someone added or replaced since is not lost",
                  }),
              }),
            },
          },
        },
      },
      responses: {
        200: json(
          z.object({
            removed: z.number().int(),
            kept: z.array(z.string()),
            inLibrary: z.array(z.string()),
          }),
          "The books are removed",
        ),
        ...errors,
      },
    }),
    async (c) => {
      const { bookIds, only } = c.req.valid("json");
      return c.json(
        await removeBooks(c.var.db, c.var.paths, c.var.clock, bookIds, only),
        200,
      );
    },
  )
  .openapi(
    createRoute({
      method: "get",
      path: "/{id}",
      tags: ["Books"],
      summary: "Get a book with its copies",
      request: { params: BookParams },
      responses: { 200: json(Book, "The book"), ...errors },
    }),
    (c) =>
      c.json(
        getBook(c.var.db, c.var.paths, c.req.valid("param").id, c.var.user.id),
        200,
      ),
  )
  .openapi(
    createRoute({
      method: "patch",
      path: "/{id}",
      tags: ["Books"],
      summary: "Edit a book's metadata and ISBNs",
      description:
        "`isbns`, when given, replaces the whole list. An ISBN that is not valid gives 400 `invalid_isbn`, an ISBN of another book gives 409 `isbn_taken` with `error.bookId`. An empty or missing `sortAs` sorts the book by a guess from its first author's name. While the book has an audiobook its `duration` is the audiobook's, and another one gives 409 `duration_from_audiobook`. The book's files move when a detail that the file patterns use changes, and a new title or new authors are written into its EPUB. A file that cannot be moved keeps its name until a later start of the server, and the edit is saved all the same.",
      request: {
        params: BookParams,
        body: {
          required: true,
          content: {
            "application/json": {
              schema: BookFields.partial()
                .extend({ sortAs: SortAs })
                .refine(notBothSeries, seriesConflict),
            },
          },
        },
      },
      responses: { 200: json(Book, "The changed book"), ...errors },
    }),
    async (c) => {
      const { id } = c.req.valid("param");
      await editBook(
        c.var.db,
        c.var.paths,
        id,
        c.req.valid("json"),
        c.var.clock,
      );
      return c.json(getBook(c.var.db, c.var.paths, id, c.var.user.id), 200);
    },
  )
  .openapi(
    createRoute({
      method: "get",
      path: "/{id}/cover",
      tags: ["Books"],
      summary: "Get a book's cover",
      description:
        "The address is the book's `coverUrl` or `thumbnailUrl`. Every new cover gets a new `v`, so the image of the current `v` may be kept for good; without it, or with an older one, it is checked again each time.",
      request: {
        params: BookParams,
        query: z.object({
          size: z.enum(["full", "thumb"]).optional().openapi({
            description: "`thumb` for the small image of lists",
          }),
          v: z.string().optional().openapi({
            description: "Which cover; changes with each new one",
          }),
        }),
      },
      responses: { 200: binary("The cover", ["image/jpeg"]), ...errors },
    }),
    async (c) => {
      const { id } = c.req.valid("param");
      const { size = "full", v } = c.req.valid("query");
      const { image, coverPath } = await readCover(
        c.var.db,
        c.var.paths,
        id,
        size,
      );
      return c.body(new Uint8Array(image), 200, {
        "content-type": "image/jpeg",
        // Only the address of the current cover stays the same image.
        "cache-control":
          v === coverPath
            ? "private, max-age=31536000, immutable"
            : "private, no-cache",
      });
    },
  )
  .openapi(
    createRoute({
      method: "put",
      path: "/{id}/cover",
      tags: ["Books"],
      summary: "Upload a cover image",
      description: `Replaces the cover, also in the book's EPUB. A JPEG, PNG, WebP or GIF of up to ${maxCoverBytes / 1024 / 1024} MB and 50 megapixels, 413 \`file_too_large\` beyond; a file that is no readable image gives 400 \`invalid_image\`.`,
      middleware: [
        limitBody(maxCoverBytes + multipartAllowance, coverTooLarge),
        requireRoom,
      ] as const,
      request: {
        params: BookParams,
        body: {
          content: {
            "multipart/form-data": {
              schema: z.object({
                file: z
                  .instanceof(File)
                  .openapi({ type: "string", format: "binary" }),
              }),
            },
          },
        },
      },
      responses: {
        200: json(Book, "The book with its new cover"),
        ...errors,
        ...fileErrors,
      },
    }),
    async (c) => {
      const { id } = c.req.valid("param");
      const { file } = c.req.valid("form");
      if (file.size > maxCoverBytes) throw coverTooLarge();
      await replaceCover(
        c.var.db,
        c.var.paths,
        id,
        new Uint8Array(await file.arrayBuffer()),
      );
      return c.json(getBook(c.var.db, c.var.paths, id, c.var.user.id), 200);
    },
  )
  .openapi(
    createRoute({
      method: "delete",
      path: "/{id}/cover",
      tags: ["Books"],
      summary: "Remove a book's cover",
      description:
        "Deletes the cover image; the book has no cover afterwards. The cover inside its EPUB stays as it is.",
      request: { params: BookParams },
      responses: { 200: json(Book, "The book without a cover"), ...errors },
    }),
    async (c) => {
      const { id } = c.req.valid("param");
      await removeCover(c.var.db, c.var.paths, id);
      return c.json(getBook(c.var.db, c.var.paths, id, c.var.user.id), 200);
    },
  )
  .openapi(
    createRoute({
      method: "post",
      path: "/{id}/cover/lookup",
      tags: ["Books"],
      summary: "Look up a cover in the catalogues",
      description:
        "Looks up the book's ISBNs in turn, like `GET /metadata/isbn/{isbn}`, and stores the first cover found as the book's cover, also in its EPUB. 404 `cover_not_found` when no catalogue has one, also for a book without ISBNs; 502 `metadata_unavailable` when the catalogues could not be reached.",
      request: { params: BookParams },
      responses: {
        200: json(Book, "The book with its new cover"),
        ...errors,
        ...catalogueErrors,
      },
    }),
    async (c) => {
      const { id } = c.req.valid("param");
      await lookUpCover(
        c.var.db,
        c.var.paths,
        resolveCatalogues(c.var.db, c.var.config.catalogues),
        id,
      );
      return c.json(getBook(c.var.db, c.var.paths, id, c.var.user.id), 200);
    },
  )
  .openapi(
    createRoute({
      method: "post",
      path: "/{id}/cover/choose",
      tags: ["Books"],
      summary: "Use a catalogue's cover",
      description:
        "Stores the cover behind a `url` of `GET /metadata/covers` as the book's cover, also in its EPUB; nothing else of the book changes. An address outside the catalogues gives 400 `validation_failed`, an image that does not come 502 `metadata_unavailable`.",
      middleware: [requireRoom] as const,
      request: {
        params: BookParams,
        body: {
          required: true,
          content: {
            "application/json": {
              schema: z.object({ url: z.url().max(2000) }),
            },
          },
        },
      },
      responses: {
        200: json(Book, "The book with its new cover"),
        ...errors,
        ...catalogueErrors,
        507: fileErrors[507],
      },
    }),
    async (c) => {
      const { id } = c.req.valid("param");
      await chooseCover(
        c.var.db,
        c.var.paths,
        resolveCatalogues(c.var.db, c.var.config.catalogues),
        id,
        c.req.valid("json").url,
      );
      return c.json(getBook(c.var.db, c.var.paths, id, c.var.user.id), 200);
    },
  )
  .openapi(
    createRoute({
      method: "post",
      path: "/{id}/lookup",
      tags: ["Books"],
      summary: "Update a book from the catalogues",
      description:
        "Looks up the book's ISBNs like `GET /metadata/isbn/{isbn}` and replaces title, subtitle, authors, description, page count, year, language, cover and genre with what the catalogues say. A field they have nothing for keeps its value, and the genre stays without a guess. With exactly one ISBN, every copy takes the binding the catalogues state. `sortAs` is guessed anew only when the authors change. The book's files follow as for an edit. 404 `metadata_not_found` when no catalogue knows the book (or it has no ISBN), 502 `metadata_unavailable` when they could not be reached; nothing changes then.",
      request: { params: BookParams },
      responses: {
        200: json(Book, "The updated book"),
        ...errors,
        ...catalogueErrors,
      },
    }),
    async (c) => {
      const { id } = c.req.valid("param");
      await refreshFromCatalogue(
        c.var.db,
        c.var.paths,
        resolveCatalogues(c.var.db, c.var.config.catalogues),
        id,
      );
      return c.json(getBook(c.var.db, c.var.paths, id, c.var.user.id), 200);
    },
  )
  .openapi(
    createRoute({
      method: "post",
      path: "/{id}/compare",
      tags: ["Books"],
      summary: "Compare a book with the catalogues",
      description:
        "Looks up the book's ISBNs as `POST /books/{id}/lookup` does and says in which details the book differs, changing nothing. `mine` and `theirs` hold the same fields, only those that differ, in the shapes `PATCH /books/{id}` takes; `mine` is null where the book has no value. Left out is what a lookup would not replace, and spacing, line breaks, kinds of dashes and apostrophes and the case of the language code are no difference. 404 `metadata_not_found` when no catalogue knows the book (or it has no ISBN), 502 `metadata_unavailable` when they could not be reached.",
      request: { params: BookParams },
      responses: {
        200: json(
          z.object({
            mine: Differing,
            theirs: Differing,
            sources: z.array(z.enum(sourceNames)),
          }),
          "The differences",
        ),
        ...errors,
        ...catalogueErrors,
      },
    }),
    async (c) => {
      const { id } = c.req.valid("param");
      return c.json(
        await compareWithCatalogue(
          c.var.db,
          resolveCatalogues(c.var.db, c.var.config.catalogues),
          id,
        ),
        200,
      );
    },
  )
  .openapi(
    createRoute({
      method: "post",
      path: "/{id}/copies",
      tags: ["Books"],
      summary: "Add a copy",
      description:
        "An `id` for the copy lets the request be sent again after a lost answer: a copy the book has by that id is not added twice. Another book's copy id gives 409 `id_taken`.",
      request: {
        params: BookParams,
        body: {
          required: true,
          content: {
            "application/json": {
              schema: CopyFields.extend({ id: z.uuid().optional() }),
            },
          },
        },
      },
      responses: { 201: json(Book, "The book with its copies"), ...errors },
    }),
    (c) => {
      const { id } = c.req.valid("param");
      addCopy(c.var.db, c.var.clock, c.var.user.id, id, c.req.valid("json"));
      return c.json(getBook(c.var.db, c.var.paths, id, c.var.user.id), 201);
    },
  )
  .openapi(
    createRoute({
      method: "patch",
      path: "/{id}/copies/{copyId}",
      tags: ["Books"],
      summary: "Change a copy's location, format or note",
      request: {
        params: CopyParams,
        body: {
          required: true,
          content: { "application/json": { schema: CopyFields } },
        },
      },
      responses: { 200: json(Book, "The book with its copies"), ...errors },
    }),
    (c) => {
      const { id, copyId } = c.req.valid("param");
      updateCopy(c.var.db, id, copyId, c.req.valid("json"));
      return c.json(getBook(c.var.db, c.var.paths, id, c.var.user.id), 200);
    },
  )
  .openapi(
    createRoute({
      method: "delete",
      path: "/{id}/copies/{copyId}",
      tags: ["Books"],
      summary: "Remove a copy",
      description:
        "Refused with 409 `copy_lent` while the copy is lent out. Removing the last copy deletes the book unless a file (e-book or audiobook), reading or loan records refer to it; `bookKept` tells which happened, and `bookInLibrary` whether the book still has a copy or a file.",
      request: { params: CopyParams },
      responses: {
        200: json(
          z.object({ bookKept: z.boolean(), bookInLibrary: z.boolean() }),
          "The copy is gone",
        ),
        ...errors,
      },
    }),
    async (c) => {
      const { id, copyId } = c.req.valid("param");
      return c.json(
        await removeCopy(c.var.db, c.var.paths, c.var.clock, id, copyId),
        200,
      );
    },
  )
  .openapi(
    createRoute({
      method: "post",
      path: "/{id}/files",
      tags: ["Books"],
      summary: "Add a file to a book",
      description:
        "Gives the book the e-book or audiobook of the upload `upload` (`POST /uploads`) and deletes the upload. An EPUB gets the book's title, authors and cover written into it; a book without a cover takes the one the upload brings, and an audiobook sets the book's length, and one shorter than listening time already logged (or without a readable length, when time is logged) is refused with 400 `beyond_end`. A format the book already has is refused with 409 `format_exists` unless `replace` is true. A file already in the library is refused with 409 `duplicate_file` and that book's id as `error.bookId`; an upload that is not complete with 409 `upload_incomplete`. An API key that sends `replace: true` is refused with 403 `key_not_allowed`.",
      request: {
        params: BookParams,
        body: {
          required: true,
          content: {
            "application/json": {
              schema: z.object({
                upload: z.string(),
                replace: z.boolean().optional(),
              }),
            },
          },
        },
      },
      responses: {
        201: json(Book, "The book with its files"),
        ...errors,
      },
    }),
    async (c) => {
      const { id } = c.req.valid("param");
      const { upload, replace } = c.req.valid("json");
      if (replace && c.var.apiKey) throw keyNotAllowed();
      await attachUpload(
        c.var.db,
        c.var.paths,
        c.var.clock,
        c.var.user.id,
        upload,
        id,
        replace,
      );
      return c.json(getBook(c.var.db, c.var.paths, id, c.var.user.id), 201);
    },
  );
