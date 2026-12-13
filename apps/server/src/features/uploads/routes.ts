import { createRoute, z } from "@hono/zod-openapi";
import { ApiError } from "../../api/errors.ts";
import { binary, errors, fileErrors, json } from "../../api/openapi.ts";
import { createRouter } from "../../api/router.ts";
import type { Catalogues } from "../../config.ts";
import { fileFormats } from "../../db/schema.ts";
import { listImport } from "../audiobooks/staged.ts";
import type { Upload } from "../books/files.ts";
import { createMatcher } from "../books/matches.ts";
import { BookMatch } from "../books/routes.ts";
import { assertRoom } from "../demo/limits.ts";
import { withGuesses } from "../metadata/guesses.ts";
import { Candidate } from "../metadata/routes.ts";
import { lookupIsbn, merge } from "../metadata/service.ts";
import type { Candidate as CandidateValue } from "../metadata/source.ts";
import { imageTypes } from "./image-type.ts";
import {
  appendPiece,
  createUpload,
  discardUpload,
  maxPieceBytes,
  openUpload,
  uploadCover,
  uploadState,
} from "./service.ts";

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
    format: z.enum(fileFormats),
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
      authors: z.array(z.string()),
      publishedYear: z.number().int().nullable(),
      matches: z.array(BookMatch).openapi({
        description:
          "Books of the library with the same title and first author",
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
        name: z.string(),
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

const PieceQuery = z.object({
  name: z.string().min(1).max(1000),
  offset: z.coerce.number().int().min(0),
  total: z.coerce.number().int().min(0),
});

/** The file's own metadata, completed by a catalogue lookup of its ISBN. */
async function candidateOf(
  catalogues: Catalogues,
  upload: Upload,
): Promise<CandidateValue | null> {
  const epub = upload.epub;
  const fromFile: CandidateValue | null = epub?.title
    ? {
        isbn13: epub.isbns[0] ?? null,
        title: epub.title,
        subtitle: null,
        authors: epub.authors,
        description: epub.description,
        pageCount: null,
        publishedYear: epub.publishedYear,
        language: epub.language,
        coverUrl: null,
        sources: ["epub"],
        categories: [],
        bindings: [],
      }
    : null;
  const isbn = epub?.isbns[0];
  const found = isbn ? await lookupIsbn(catalogues, isbn) : null;
  if (found === null || typeof found === "string") return fromFile;
  return fromFile ? merge(fromFile, found) : found;
}

const coverUrlOf = (id: string) => `/api/v1/uploads/${id}/cover`;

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
      method: "post",
      path: "/",
      tags: ["Uploads"],
      summary: "Start an upload",
      description:
        "An upload holds one e-book (EPUB or PDF) or the audio files of an audiobook, sent in pieces through `PUT /uploads/{id}/files`. With `import`, it holds that entry of the import folder instead and takes no files; the entry stays where it is until the book is added. Its id goes to `POST /books` or `POST /books/{id}/files` as `upload`. Uploads that nothing has touched for a day are deleted when a new one starts.",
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
        "A file that is `complete: false` holds `size` bytes so far; continue it from there. Once every file is complete, `contents` says what they hold, and its `candidate.matches` the books of the library it may belong to (`POST /books/{id}/files` adds it to one). Files the library has already are refused with 409 `duplicate_file` and that book's id as `error.bookId`; other files than EPUB, PDF, MP3, M4A and M4B with 400 `unsupported_file`.",
      request: { params: UploadParams },
      responses: { 200: json(UploadState, "The upload"), ...errors },
    }),
    async (c) => {
      const { id } = c.req.valid("param");
      const { paths, db } = c.var;
      const { files } = await uploadState(paths, id);
      if (files.length === 0 || files.some((file) => !file.complete)) {
        return c.json({ id, files, contents: null }, 200);
      }
      const opened = await openUpload(db, paths, id);
      const match = createMatcher(db, c.var.user.id);
      if (opened.kind === "ebook") {
        const { upload, name } = opened;
        const candidate = await candidateOf(c.var.config.catalogues, upload);
        return c.json(
          {
            id,
            files,
            contents: {
              kind: "ebook" as const,
              name,
              format: upload.format,
              size: upload.size,
              isProtected: upload.epub?.isProtected ?? false,
              candidate:
                candidate &&
                (await withGuesses(
                  db,
                  c.var.config.catalogues,
                  match,
                  candidate,
                )),
              coverUrl: upload.epub?.cover ? coverUrlOf(id) : null,
            },
          },
          200,
        );
      }
      const { staged } = opened;
      return c.json(
        {
          id,
          files,
          contents: {
            kind: "audiobook" as const,
            name: staged.name,
            size: staged.layout.size,
            duration: staged.layout.duration,
            tracks: staged.layout.tracks.length,
            chapters: staged.layout.chapters.length,
            candidate: {
              ...staged.candidate,
              matches: await match({ isbns: [], ...staged.candidate }),
            },
            coverUrl: staged.coverFile ? coverUrlOf(id) : null,
          },
        },
        200,
      );
    },
  )
  .openapi(
    createRoute({
      method: "put",
      path: "/{id}/files",
      tags: ["Uploads"],
      summary: "Send a piece of a file",
      description: `The body is the piece as raw bytes (up to ${maxPieceBytes / 1024 / 1024} MB). \`name\` is the file's path inside the upload, \`/\`-separated; \`offset\` must be the size the server holds, else 409 \`offset_mismatch\` with \`error.size\` to continue from; while another piece of the file is still arriving, 409 \`piece_in_progress\`, also with \`error.size\`. \`total\` is the file's size, at most 300 MB for an e-book. The file is complete when \`size\` reaches \`total\`. An upload holds one e-book or up to 500 audio files, 409 \`too_many_files\` beyond; other files than EPUB, PDF, MP3, M4A and M4B give 400 \`unsupported_file\`.`,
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
      if (config.demo) {
        await assertRoom([paths.dataDir, paths.ebookDir, paths.audiobookDir]);
      }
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
  );
