import { createRoute, z } from "@hono/zod-openapi";
import { ApiError } from "../../api/errors.ts";
import { requireAdmin } from "../../api/guards.ts";
import {
  binary,
  catalogueErrors,
  errors,
  fileErrors,
  json,
} from "../../api/openapi.ts";
import { PaginationQuery } from "../../api/pagination.ts";
import { createRouter } from "../../api/router.ts";
import { ebookFormats } from "../../db/schema.ts";
import { listImport } from "../audiobooks/staged.ts";
import { BookFields, BookMatch } from "../books/routes.ts";
import { requireRoom } from "../demo/limits.ts";
import { foundBy } from "../metadata/find.ts";
import { Candidate } from "../metadata/routes.ts";
import { sourceNames } from "../metadata/source.ts";
import { maxTranscriptBytes } from "../transcripts/store.ts";
import {
  audiobookCover,
  audiobookGaps,
  audiobookProblemCodes,
  importAudiobooks,
  lookUpAudiobook,
  proposeAudiobooks,
} from "./audiobook-batch.ts";
import {
  batchCover,
  batchProblemCodes,
  importBatch,
  lookUpGroup,
  proposeBatch,
} from "./batch.ts";
import { imageTypes } from "./image-type.ts";
import {
  appendPiece,
  createUpload,
  discardUpload,
  getUpload,
  maxPieceBytes,
  uploadCover,
} from "./service.ts";
import { countWaiting } from "./waiting.ts";

const ImportItem = z
  .object({
    name: z.string(),
    files: z.number().int(),
    size: z.number().int(),
    duration: z.number().int().openapi({ description: "Milliseconds" }),
  })
  .openapi("ImportItem");

const EbookContents = z
  .object({
    kind: z.literal("ebook"),
    name: z.string().openapi({ description: "The file's name" }),
    format: z.enum(ebookFormats),
    size: z.number().int(),
    isProtected: z.boolean(),
    candidate: Candidate.nullable().openapi({
      description:
        "For an EPUB, the metadata inside the file completed by a catalogue lookup of its ISBN; null when it has no title, and for a PDF. Its `coverUrl` is only the lookup's.",
    }),
    coverUrl: z
      .string()
      .nullable()
      .openapi({ description: "The EPUB's own cover" }),
  })
  .openapi("EbookContents");

const AudiobookContents = z
  .object({
    kind: z.literal("audiobook"),
    name: z.string().openapi({
      description: "The import entry's name; `Audiobook` for sent files",
    }),
    size: z.number().int(),
    duration: z.number().int().openapi({ description: "Milliseconds" }),
    tracks: z.number().int(),
    chapters: z.number().int(),
    candidate: z.object({
      title: z.string(),
      subtitle: z.string().nullable(),
      authors: z.array(z.string()),
      narrators: z.array(z.string()),
      publishedYear: z.number().int().nullable(),
      description: z.string().nullable(),
      genreId: z.string().nullable().openapi({
        description: "A built-in genre, guessed from the files' own",
      }),
      language: z.string().nullable(),
      isbn13: z.string().nullable().openapi({
        description:
          "Audible's number of the book, when that is an ISBN; null when a book of the library has it that shares neither title nor author",
      }),
      series: z
        .object({
          id: z.string().nullable().openapi({
            description: "The library's series of this name, or null",
          }),
          name: z.string(),
          position: z.number().nullable(),
        })
        .nullable(),
      matches: z.array(BookMatch).openapi({
        description:
          "Books of the library with this ISBN, or the same title and first author",
      }),
    }),
    coverUrl: z.string().nullable(),
  })
  .openapi("AudiobookContents");

const UploadState = z
  .object({
    id: z.string(),
    files: z.array(
      z.object({
        name: z.string().openapi({
          description: "The file's path inside the upload",
        }),
        sentAs: z.string().optional().openapi({
          description:
            "The `name` it was sent under, when that differs from its path",
        }),
        size: z.number().int(),
        complete: z.boolean(),
      }),
    ),
    contents: z
      .discriminatedUnion("kind", [EbookContents, AudiobookContents])
      .nullable()
      .openapi({
        description:
          "What the files hold, once there is at least one and every one is complete",
      }),
  })
  .openapi("Upload");

const UploadParams = z.object({ id: z.string() });

const BatchProblem = z
  .object({ code: z.enum(batchProblemCodes), message: z.string() })
  .openapi("BatchProblem");

const BatchItem = z
  .object({
    key: z.string().openapi({
      description:
        "Names the item: the first file's path in the import folder, after `/audiobook/` for one in the audiobook folder",
    }),
    importFolder: z.enum(["ebook", "audiobook"]).openapi({
      description:
        "The folder whose `_import` holds the item. `audiobook` is deprecated: from 2.0 on, e-books are imported only from the e-book folder.",
    }),
    files: z.array(
      z.object({
        path: z.string(),
        format: z.enum(ebookFormats).nullable().openapi({
          description: "Null when the file could not be read",
        }),
        size: z.number().int(),
      }),
    ),
    book: z.object({
      title: z.string(),
      authors: z.array(z.string()),
      isbns: z.array(z.string()),
      language: z.string().nullable(),
      description: z.string().nullable(),
      publishedYear: z.number().int().nullable(),
      genreId: z.string().nullable().openapi({
        description:
          "A built-in genre, guessed from Calibre's tags, else the EPUB's subjects",
      }),
      series: z
        .object({ name: z.string(), position: z.number().nullable() })
        .nullable(),
    }),
    fromCalibre: z.boolean().openapi({
      description: "Whether the book is described by Calibre's `metadata.opf`",
    }),
    coverUrl: z.string().nullable().openapi({
      description: "Calibre's cover image, else the first EPUB's own",
    }),
    duplicateOf: z.string().nullable().openapi({
      description: "The book that has one of the files already",
    }),
    matches: z.array(BookMatch).openapi({
      description:
        "Books of the library with one of the ISBNs, or with one printed in the text and a title that fits, then with the same title and first author",
    }),
    proposal: z.enum(["new", "attach", "skip"]),
    bookId: z.string().nullable().openapi({
      description: "The book to attach the files to, with `attach`",
    }),
    problem: BatchProblem.nullable().openapi({
      description:
        "Why the proposal is `skip`: `duplicate_file`, `format_exists`, `unsupported_file` or `unreadable_file`",
    }),
  })
  .openapi("BatchItem");

const BatchLookup = z
  .object({
    foundBy: z.enum(foundBy).nullable().openapi({
      description:
        "How `match`, the book when the lookup is sure of it, was found. `isbn`: the files name the ISBN; `printed_isbn`: it is printed in the text, and the catalogue's title fits; `title_author`: title and first author fit, but the edition is a guess, so its ISBN is not the book's and its page count is left out; null without a match",
    }),
    match: Candidate.nullable(),
    candidates: z.array(Candidate).openapi({
      description:
        "What a search by title and author found, then the books of `doubtfulIsbns`, for the user to choose from; empty when an ISBN led to the match",
    }),
    doubtfulIsbns: z
      .array(z.object({ isbn: z.string(), title: z.string() }))
      .openapi({
        description:
          "The files' ISBNs that lead to a book, named by its `title`, whose title and authors both differ from the files'. An import without `details` leaves them out when there is a match",
      }),
  })
  .openapi("BatchLookup");

const BatchDetails = BookFields.pick({
  title: true,
  isbns: true,
  subtitle: true,
  authors: true,
  narrators: true,
  description: true,
  pageCount: true,
  publishedYear: true,
  language: true,
  genreId: true,
  seriesName: true,
  seriesPosition: true,
})
  .extend({
    coverUrl: z.url().max(2000).nullable().optional().openapi({
      description:
        "A lookup's cover, stored in place of the files' own; a cover that cannot be downloaded is skipped",
    }),
    sources: z.array(z.enum(sourceNames)).optional(),
  })
  .openapi("BatchDetails");

const BatchChoice = z
  .discriminatedUnion("action", [
    z.object({
      key: z.string().min(1),
      action: z.literal("new"),
      details: BatchDetails.optional().openapi({
        description:
          "The book's details as the client showed them, such as a lookup's (`GET /uploads/import-batch/lookup`), in place of what the files say; without `isbns`, the book keeps the files'. Without details the files describe the book.",
      }),
    }),
    z.object({
      key: z.string().min(1),
      action: z.literal("attach"),
      bookId: z.string().min(1),
    }),
  ])
  .openapi("BatchChoice");

const BatchQuery = PaginationQuery.extend({
  limit: PaginationQuery.shape.limit.unwrap().optional(),
});

const AudiobookBatchProblem = z
  .object({ code: z.enum(audiobookProblemCodes), message: z.string() })
  .openapi("AudiobookBatchProblem");

const AudiobookBatchItem = z
  .object({
    key: z.string().openapi({
      description:
        "The path in the import folder of the audiobook's folder, with a slash at its end, or of its single file; names the item",
    }),
    files: z.number().int(),
    size: z.number().int(),
    duration: z.number().int().openapi({
      description:
        "Milliseconds, as far as the tags tell; 0 when they do not at all",
    }),
    book: z.object({
      title: z.string(),
      subtitle: z.string().nullable(),
      authors: z.array(z.string()),
      narrators: z.array(z.string()),
      publishedYear: z.number().int().nullable(),
      description: z.string().nullable(),
      genreId: z.string().nullable().openapi({
        description: "A built-in genre, guessed from the files' own",
      }),
      language: z.string().nullable(),
      isbn13: z.string().nullable().openapi({
        description: "Audible's number of the book, when that is an ISBN",
      }),
      series: z
        .object({ name: z.string(), position: z.number().nullable() })
        .nullable(),
    }),
    coverUrl: z.string().nullable(),
    gaps: z.array(z.enum(audiobookGaps)).openapi({
      description:
        "What the files leave out and a catalogue lookup may fill (`GET /uploads/import-audiobooks/lookup`)",
    }),
    matches: z.array(BookMatch).openapi({
      description:
        "Books of the library with this ISBN, or the same title and first author",
    }),
    proposal: z.enum(["new", "attach", "skip"]),
    bookId: z.string().nullable().openapi({
      description: "The book to attach the audiobook to, with `attach`",
    }),
    problem: AudiobookBatchProblem.nullable().openapi({
      description:
        "Why the proposal is `skip`: `format_exists`, `unreadable_file`, `mixed_folder` or `crowded_folder`",
    }),
  })
  .openapi("AudiobookBatchItem");

const ListedAudiobook = z.object({
  key: z.string().min(1),
  files: z.number().int().openapi({ description: "As the proposal said" }),
  size: z.number().int().openapi({ description: "As the proposal said" }),
});

const AudiobookFills = BookFields.pick({
  authors: true,
  description: true,
  genreId: true,
  publishedYear: true,
})
  .extend({
    coverUrl: BatchDetails.shape.coverUrl.openapi({
      description:
        "A lookup's cover, stored when the files bring none; a cover that cannot be downloaded is skipped",
    }),
    sources: BatchDetails.shape.sources,
  })
  .openapi("AudiobookFills");

const AudiobookBatchChoice = z
  .discriminatedUnion("action", [
    ListedAudiobook.extend({
      action: z.literal("new"),
      details: AudiobookFills.optional().openapi({
        description:
          "What to fill the item's `gaps` with, such as a lookup's (`GET /uploads/import-audiobooks/lookup`); what the files say stays. Without details, the server looks a book with gaps up itself.",
      }),
    }),
    ListedAudiobook.extend({
      action: z.literal("attach"),
      bookId: z.string().min(1),
    }),
  ])
  .openapi("AudiobookBatchChoice");

const PieceQuery = z.object({
  name: z.string().min(1).max(1000),
  offset: z.coerce.number().int().min(0),
  total: z.coerce.number().int().min(1),
});

export const uploadsRoutes = createRouter()
  .openapi(
    createRoute({
      method: "get",
      path: "/import",
      tags: ["Uploads"],
      summary: "List what waits in the import folder",
      description:
        "Folders and single audio files in `_import` inside the audiobook folder. Hidden entries and entries without audio are left out. Start an upload with `import` set to an entry's `name` to add it.",
      responses: {
        200: json(z.object({ items: z.array(ImportItem) }), "The entries"),
        ...errors,
      },
    }),
    async (c) => c.json({ items: await listImport(c.var.paths) }, 200),
  )
  .openapi(
    createRoute({
      method: "get",
      path: "/waiting",
      tags: ["Uploads"],
      summary: "Count the books in the import folders",
      middleware: [requireAdmin] as const,
      description:
        "Admins only. How many items `GET /uploads/import-batch` and `GET /uploads/import-audiobooks` have, estimated from the names of files and folders alone, so that it answers quickly. A folder with audio files directly in it counts as one audiobook together with its subfolders, unless M4Bs in there have different names: then each M4B directly in it counts as one, even when they are parts of one book, and each subfolder is looked at by itself. An import folder that is missing or cannot be read holds nothing.",
      responses: {
        200: json(
          z.object({ ebooks: z.number().int(), audiobooks: z.number().int() }),
          "The counts",
        ),
        ...errors,
      },
    }),
    async (c) => c.json(await countWaiting(c.var.paths), 200),
  )
  .openapi(
    createRoute({
      method: "get",
      path: "/import-batch",
      tags: ["Uploads"],
      summary: "Propose books for the e-books in the import folder",
      middleware: [requireAdmin] as const,
      description:
        "Admins only. Every EPUB and PDF below `_import` inside the e-book folder, then those inside the audiobook folder (deprecated, until 2.0), hidden entries and folders that hold audio files left out. The e-books of a folder with a `metadata.opf` (a book of a Calibre library) are one item, described by that file and pictured by its `cover.jpg`; elsewhere e-books of the same name are one item. An item's `book` comes from Calibre's file, then the EPUB's own metadata, then the file name; `POST /uploads/import-batch` completes a new book by a catalogue lookup. Every file of an answer is read first, so ask for a large folder page by page, with `limit`; without it, the answer has all items and no `nextCursor`.",
      request: { query: BatchQuery },
      responses: {
        200: json(
          z.object({
            items: z.array(BatchItem),
            nextCursor: z.string().nullable().optional().openapi({
              description: "With `limit`: the next page's `cursor`",
            }),
          }),
          "The proposals",
        ),
        ...errors,
      },
    }),
    async (c) => {
      const query = c.req.valid("query");
      const { items, nextCursor } = await proposeBatch(
        c.var,
        c.var.user.id,
        query,
      );
      return c.json(query.limit ? { items, nextCursor } : { items }, 200);
    },
  )
  .openapi(
    createRoute({
      method: "get",
      path: "/import-batch/cover",
      tags: ["Uploads"],
      summary: "Get the cover an item of the import folder brings",
      middleware: [requireAdmin] as const,
      description:
        "Calibre's cover image, else the first EPUB's own. Its type is told by its bytes: 400 `invalid_image` for anything but JPEG, PNG, WebP and GIF.",
      request: { query: z.object({ key: z.string().min(1) }) },
      responses: {
        200: binary("The image", [...imageTypes]),
        ...errors,
      },
    }),
    async (c) => {
      const cover = await batchCover(c.var.paths, c.req.valid("query").key);
      if (!cover) {
        throw new ApiError(404, "not_found", "The item has no cover");
      }
      return c.body(Buffer.from(cover.bytes), 200, {
        "content-type": cover.type,
        "cache-control": "private, no-cache",
      });
    },
  )
  .openapi(
    createRoute({
      method: "post",
      path: "/import-batch",
      tags: ["Uploads"],
      summary: "Add e-books of the import folder",
      middleware: [requireAdmin, requireRoom] as const,
      description:
        "Admins only. Adds the chosen items of `GET /uploads/import-batch` one after another: `new` as a new book, completed by a catalogue lookup when it has an ISBN or an author (only a match that `GET /uploads/import-batch/lookup` would give counts, and only for what the files leave out), `attach` to the book `bookId`. Each file leaves the import folder once it is stored, with Calibre's files once the whole item is. An item that fails stays where it is and has its `error`: `not_found` when it is no longer in the import folder, `duplicate_file`, `format_exists`, `isbn_taken`, `unsupported_file`, `unreadable_file`, `file_too_large`. Send a few items at a time to show progress.",
      request: {
        body: {
          required: true,
          content: {
            "application/json": {
              schema: z.object({
                items: z.array(BatchChoice).min(1).max(50),
              }),
            },
          },
        },
      },
      responses: {
        200: json(
          z.object({
            results: z.array(
              z.object({
                key: z.string(),
                bookId: z.string().nullable(),
                error: BatchProblem.nullable(),
              }),
            ),
          }),
          "What became of each item",
        ),
        ...errors,
        ...fileErrors,
      },
    }),
    async (c) =>
      c.json(
        {
          results: await importBatch(
            c.var,
            c.var.user.id,
            c.req.valid("json").items,
          ),
        },
        200,
      ),
  )
  .openapi(
    createRoute({
      method: "get",
      path: "/import-audiobooks",
      tags: ["Uploads"],
      summary: "Propose books for the audiobooks in the import folder",
      middleware: [requireAdmin] as const,
      description:
        "Admins only. A folder below `_import` that holds audio files is one audiobook, with folders named like `CD 1` in it; so is a single audio file at the top. When the files of a folder name several albums, each M4B is an audiobook, and the other files are one item with the problem `mixed_folder`. A folder with other books, such as EPUBs, beside its audiobook has the problem `crowded_folder`, unless the audiobook is a single file, which is then the item. Hidden entries are left out. Only the tags are read: whether the library has the files already shows when they are added.",
      request: { query: PaginationQuery },
      responses: {
        200: json(
          z.object({
            items: z.array(AudiobookBatchItem),
            nextCursor: z.string().nullable(),
          }),
          "The proposals",
        ),
        ...errors,
      },
    }),
    async (c) =>
      c.json(
        await proposeAudiobooks(c.var, c.var.user.id, c.req.valid("query")),
        200,
      ),
  )
  .openapi(
    createRoute({
      method: "get",
      path: "/import-audiobooks/cover",
      tags: ["Uploads"],
      summary: "Get the cover an audiobook of the import folder brings",
      middleware: [requireAdmin] as const,
      description:
        "The picture in its files, else the image `cover` or `folder` beside them. Its type is told by its bytes: 400 `invalid_image` for anything but JPEG, PNG, WebP and GIF.",
      request: { query: z.object({ key: z.string().min(1) }) },
      responses: {
        200: binary("The image", [...imageTypes]),
        ...errors,
      },
    }),
    async (c) => {
      const cover = await audiobookCover(
        c.var.paths.importDir,
        c.req.valid("query").key,
      );
      if (!cover) {
        throw new ApiError(404, "not_found", "The item has no cover");
      }
      return c.body(Buffer.from(cover.bytes), 200, {
        "content-type": cover.type,
        "cache-control": "private, no-cache",
      });
    },
  )
  .openapi(
    createRoute({
      method: "post",
      path: "/import-audiobooks",
      tags: ["Uploads"],
      summary: "Add audiobooks of the import folder",
      middleware: [requireAdmin, requireRoom] as const,
      description:
        "Admins only. Adds the chosen items of `GET /uploads/import-audiobooks` one after another: `new` as a new book, described by the tags and, where these have `gaps`, by a catalogue lookup when it has an ISBN or an author (only a sure match counts), `attach` to the book `bookId`. What is added leaves the import folder. An item that fails stays where it is and has its `error`: `not_found` when it or the book is no longer there, `duplicate_file`, `format_exists`, `unreadable_file`, `mixed_folder`, `crowded_folder`, or `changed` when its files are no longer those of the proposal, as while they are still being copied. Every file is read as a whole, so send one item at a time to show progress.",
      request: {
        body: {
          required: true,
          content: {
            "application/json": {
              schema: z.object({
                items: z.array(AudiobookBatchChoice).min(1).max(50),
              }),
            },
          },
        },
      },
      responses: {
        200: json(
          z.object({
            results: z.array(
              z.object({
                key: z.string(),
                bookId: z.string().nullable(),
                error: AudiobookBatchProblem.nullable(),
              }),
            ),
          }),
          "What became of each item",
        ),
        ...errors,
        ...fileErrors,
      },
    }),
    async (c) =>
      c.json(
        {
          results: await importAudiobooks(
            c.var,
            c.var.user.id,
            c.req.valid("json").items,
          ),
        },
        200,
      ),
  )
  .openapi(
    createRoute({
      method: "post",
      path: "/",
      tags: ["Uploads"],
      summary: "Start an upload",
      description:
        "An upload holds one e-book (EPUB or PDF) or the audio files of an audiobook, with its VTT files if it has them, sent in pieces through `PUT /uploads/{id}/files`. With `import`, it holds that entry of the import folder instead and takes no files; the entry stays where it is until the book is added. Its id goes to `POST /books` or `POST /books/{id}/files` as `upload`. Uploads that nothing has touched for a day are deleted when a new one starts.",
      request: {
        body: {
          required: true,
          content: {
            "application/json": {
              schema: z.object({
                import: z.string().min(1).optional().openapi({
                  description: "The name of an entry of the import folder",
                }),
              }),
            },
          },
        },
      },
      responses: {
        201: json(z.object({ id: z.string() }), "The upload"),
        ...errors,
      },
    }),
    async (c) =>
      c.json(
        {
          id: await createUpload(c.var.paths, c.var.clock, c.req.valid("json")),
        },
        201,
      ),
  )
  .openapi(
    createRoute({
      method: "get",
      path: "/{id}",
      tags: ["Uploads"],
      summary: "Show an upload and what it holds",
      description:
        "A file that is `complete: false` holds `size` bytes so far; continue it from there. Once every file is complete, `contents` says what they hold, and its `candidate.matches` the books of the library it may belong to (`POST /books/{id}/files` adds it to one). Files the library has already are refused with 409 `duplicate_file` and that book's id as `error.bookId`; other files than EPUB, PDF, MP3, M4A, M4B and VTT with 400 `unsupported_file`; an EPUB, PDF, MP3, M4A or M4B that cannot be read with 400 `unreadable_file`.",
      request: { params: UploadParams },
      responses: { 200: json(UploadState, "The upload"), ...errors },
    }),
    async (c) =>
      c.json(
        await getUpload(c.var, c.var.user.id, c.req.valid("param").id),
        200,
      ),
  )
  .openapi(
    createRoute({
      method: "put",
      path: "/{id}/files",
      tags: ["Uploads"],
      summary: "Send a piece of a file",
      middleware: [requireRoom] as const,
      description: `The body is the piece as raw bytes (up to ${maxPieceBytes / 1024 / 1024} MB). \`name\` is the file's path inside the upload, \`/\`-separated; characters that no disk takes are replaced, and a number is added where that makes two names the same. \`offset\` must be the size the server holds, else 409 \`offset_mismatch\` with \`error.size\` to continue from; while another piece of the file is still arriving, 409 \`piece_in_progress\`, also with \`error.size\`. \`total\` is the file's size, at most 300 MB for an e-book and ${maxTranscriptBytes / 1024 / 1024} MB for a VTT file. The file is complete when \`size\` reaches \`total\`. An upload holds one e-book, or up to 500 audio files and beside them up to 500 VTT files, 409 \`too_many_files\` beyond; other files than EPUB, PDF, MP3, M4A, M4B and VTT give 400 \`unsupported_file\`.`,
      request: {
        params: UploadParams,
        query: PieceQuery,
        body: {
          required: true,
          content: {
            "application/octet-stream": {
              schema: z.string().openapi({ type: "string", format: "binary" }),
            },
          },
        },
      },
      responses: {
        200: json(
          z.object({ size: z.number().int(), complete: z.boolean() }),
          "The size held now",
        ),
        ...errors,
        ...fileErrors,
      },
    }),
    async (c) => {
      const { config, paths } = c.var;
      const { id } = c.req.valid("param");
      const { name, offset, total } = c.req.valid("query");
      const stored = await appendPiece(
        paths,
        id,
        name,
        { offset, total },
        c.req.raw.body ?? new Blob([]).stream(),
        config.demo,
      );
      return c.json(stored, 200);
    },
  )
  .openapi(
    createRoute({
      method: "get",
      path: "/{id}/cover",
      tags: ["Uploads"],
      summary: "Get the cover an upload brings",
      description:
        "An EPUB's cover, or an audiobook's picture inside a track or as `cover` or `folder` image file beside the tracks. Its type is told by its bytes: 400 `invalid_image` for anything but JPEG, PNG, WebP and GIF.",
      request: { params: UploadParams },
      responses: {
        200: binary("The image", [...imageTypes]),
        ...errors,
      },
    }),
    async (c) => {
      const { id } = c.req.valid("param");
      const cover = await uploadCover(c.var.db, c.var.paths, id);
      if (!cover) {
        throw new ApiError(404, "not_found", "The upload has no cover");
      }
      return c.body(Buffer.from(cover.bytes), 200, {
        "content-type": cover.type,
        "cache-control": "private, max-age=86400",
      });
    },
  )
  .openapi(
    createRoute({
      method: "delete",
      path: "/{id}",
      tags: ["Uploads"],
      summary: "Discard an upload",
      description:
        "An entry of the import folder is left where it is. An upload that is gone already is no error.",
      request: { params: UploadParams },
      responses: { 204: { description: "Discarded" }, ...errors },
    }),
    async (c) => {
      await discardUpload(c.var.paths, c.req.valid("param").id);
      return c.body(null, 204);
    },
  )
  // Last, since the schema of a candidate takes over the description of the
  // first route that has one, and older clients are held to that one.
  .openapi(
    createRoute({
      method: "get",
      path: "/import-batch/lookup",
      tags: ["Uploads"],
      summary: "Look up an item of the import folder in the catalogues",
      middleware: [requireAdmin] as const,
      description:
        "Admins only. Looks for the files' ISBNs, whose book must fit the title or an author, then for those printed in the text, then by title and first author. Send what the user takes of it as `details` to `POST /uploads/import-batch`.",
      request: { query: z.object({ key: z.string().min(1) }) },
      responses: {
        200: json(BatchLookup, "What the catalogues know"),
        ...errors,
        ...fileErrors,
        ...catalogueErrors,
      },
    }),
    async (c) =>
      c.json(
        await lookUpGroup(c.var, c.var.user.id, c.req.valid("query").key),
        200,
      ),
  )
  .openapi(
    createRoute({
      method: "get",
      path: "/import-audiobooks/lookup",
      tags: ["Uploads"],
      summary: "Look an audiobook of the import folder up in the catalogues",
      middleware: [requireAdmin] as const,
      description:
        "Admins only. Looks the book up by its ISBN, unless that leads to another book, then by title and first author. A match may be a printed edition, so only what the files leave out is to be taken from it. 502 `metadata_unavailable` when the catalogues do not answer.",
      request: { query: z.object({ key: z.string().min(1) }) },
      responses: {
        200: json(BatchLookup, "What the catalogues found"),
        ...errors,
        ...catalogueErrors,
      },
    }),
    async (c) =>
      c.json(
        await lookUpAudiobook(c.var, c.var.user.id, c.req.valid("query").key),
        200,
      ),
  );
