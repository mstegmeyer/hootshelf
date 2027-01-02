import { createRoute, z } from "@hono/zod-openapi";
import { compress } from "hono/compress";
import { limitBody } from "../../api/body-limit.ts";
import { ApiError } from "../../api/errors.ts";
import { binary, errors, fileErrors, json } from "../../api/openapi.ts";
import { createRouter } from "../../api/router.ts";
import { libraryFilters } from "../books/routes.ts";
import { requireRoom } from "../demo/limits.ts";
import { attachment } from "../files/serve.ts";
import { maxHits } from "./line-search.ts";
import {
  appendTranscript,
  deleteTranscript,
  searchTranscripts,
  transcriptDownload,
  transcriptLines,
  transcriptState,
  uploadTranscript,
} from "./service.ts";
import { maxTranscriptBytes } from "./store.ts";

const tooLarge = () =>
  new ApiError(
    413,
    "file_too_large",
    `A transcript can be up to ${maxTranscriptBytes / 1024 / 1024} MB`,
  );

const TranscriptState = z
  .object({
    createdAt: z.number().int().openapi({
      description: "The audiobook's `createdAt`; an upload sends it back",
    }),
    tracks: z
      .array(
        z.object({
          name: z.string().openapi({ description: "The file's name" }),
          duration: z
            .number()
            .int()
            .openapi({ description: "Milliseconds, 0 when unknown" }),
        }),
      )
      .openapi({ description: "In playing order" }),
    transcript: z
      .object({
        createdAt: z.number().int(),
        lines: z.number().int(),
        hasCopies: z.boolean().openapi({
          description: "Whether a VTT file of it lies beside every audio file",
        }),
        until: z.number().int().nullable().openapi({
          description:
            "How far a transcript made in the browser reaches, in milliseconds; null when it is complete",
        }),
        inBrowser: z.boolean().openapi({
          description: "Whether it was made in the browser, not uploaded",
        }),
        model: z.string().nullable().openapi({
          description:
            "The speech model that made it in the browser; null when it was uploaded",
        }),
      })
      .nullable(),
  })
  .openapi("TranscriptState");

const TranscriptLines = z
  .object({
    sha256: z.string().openapi({
      description:
        "The audiobook's, as in the library: whether the lines belong to a copy of it",
    }),
    createdAt: z.number().int().openapi({
      description: "When the transcript was made",
    }),
    until: z.number().int().nullable().openapi({
      description:
        "How far an unfinished transcript reaches, in milliseconds; null when it is complete",
    }),
    inBrowser: z.boolean().openapi({
      description: "Whether it was made in the browser, not uploaded",
    }),
    lines: z
      .array(
        z.object({
          start: z.number().int(),
          end: z.number().int(),
          text: z.string().openapi({ description: "Plain text" }),
        }),
      )
      .openapi({
        description:
          "In the order of their starts, in milliseconds on the whole book's timeline",
      }),
  })
  .openapi("TranscriptLines");

const FileParams = z.object({ fileId: z.string() });

export const transcriptsRoutes = createRouter()
  .openapi(
    createRoute({
      method: "get",
      path: "/{fileId}/transcript",
      tags: ["Files"],
      summary: "Whether an audiobook has a transcript",
      description: "An e-book gives 400 `not_audiobook`.",
      request: { params: FileParams },
      responses: {
        200: json(TranscriptState, "The audiobook's tracks and transcript"),
        ...errors,
      },
    }),
    (c) => c.json(transcriptState(c.var.db, c.req.valid("param").fileId), 200),
  )
  .openapi(
    createRoute({
      method: "put",
      path: "/{fileId}/transcript",
      tags: ["Files"],
      summary: "Upload an audiobook's transcript",
      description: `Stores WebVTT files in place of the audiobook's transcript: one for the whole book, or one for each track, matched by name and else in the order of their names. Up to ${maxTranscriptBytes / 1024 / 1024} MB, 413 \`file_too_large\` beyond. Files that do not fit the audiobook give 400 \`invalid_transcript\`, a \`createdAt\` of audio that was replaced since 409 \`audiobook_replaced\`, and an e-book 400 \`not_audiobook\`.`,
      middleware: [
        limitBody(maxTranscriptBytes, tooLarge),
        requireRoom,
      ] as const,
      request: {
        params: FileParams,
        body: {
          required: true,
          content: {
            "application/json": {
              schema: z.object({
                createdAt: z.number().int(),
                files: z
                  .array(z.object({ name: z.string(), text: z.string() }))
                  .min(1)
                  .max(1000),
              }),
            },
          },
        },
      },
      responses: {
        200: json(TranscriptState, "The stored transcript"),
        ...errors,
        ...fileErrors,
      },
    }),
    async (c) =>
      c.json(
        await uploadTranscript(
          c.var.db,
          c.var.paths.audiobookDir,
          c.var.clock,
          c.req.valid("param").fileId,
          c.req.valid("json"),
        ),
        200,
      ),
  )
  .openapi(
    createRoute({
      method: "get",
      path: "/{fileId}/transcript/lines",
      tags: ["Files"],
      summary: "Read an audiobook's transcript",
      description:
        "All its lines at once, about 1 MB for a long audiobook. 404 without a transcript; an e-book gives 400 `not_audiobook`.",
      middleware: [compress({ encoding: "gzip" })] as const,
      request: { params: FileParams },
      responses: {
        200: json(TranscriptLines, "The transcript's lines"),
        ...errors,
      },
    }),
    (c) => c.json(transcriptLines(c.var.db, c.req.valid("param").fileId), 200),
  )
  .openapi(
    createRoute({
      method: "post",
      path: "/{fileId}/transcript/lines",
      tags: ["Files"],
      summary: "Add a piece of an audiobook's transcript",
      description:
        "For a transcript that is made bit by bit. The first piece starts at 0, each further one where the saved lines end and from the same `model`, else 409 `transcript_moved_on`. The first piece also takes the place of the transcript whose `createdAt` it names in `replaces`. A piece that ends at the audiobook's length completes the transcript. A piece or a line that does not fit the audiobook gives 400 `invalid_transcript`, a `createdAt` of audio that was replaced since 409 `audiobook_replaced`, and an e-book 400 `not_audiobook`.",
      middleware: [requireRoom] as const,
      request: {
        params: FileParams,
        body: {
          required: true,
          content: {
            "application/json": {
              schema: z.object({
                createdAt: z.number().int(),
                // The only model there was before pages named theirs.
                model: z
                  .string()
                  .min(1)
                  .max(100)
                  .default("Cohere Transcribe 2.0")
                  .openapi({ description: "The speech model's name" }),
                replaces: z.number().int().optional(),
                from: z.number().int().openapi({
                  description: "Milliseconds on the whole book's timeline",
                }),
                to: z.number().int(),
                lines: z
                  .array(
                    z.object({
                      start: z.number().int(),
                      end: z.number().int(),
                      text: z.string().min(1).max(2000),
                    }),
                  )
                  .max(5000),
              }),
            },
          },
        },
      },
      responses: {
        200: json(TranscriptState, "The transcript with the piece"),
        ...errors,
        ...fileErrors,
      },
    }),
    async (c) =>
      c.json(
        await appendTranscript(
          c.var.db,
          c.var.paths.audiobookDir,
          c.var.clock,
          c.req.valid("param").fileId,
          c.req.valid("json"),
        ),
        200,
      ),
  )
  .openapi(
    createRoute({
      method: "get",
      path: "/{fileId}/transcript.vtt",
      tags: ["Files"],
      summary: "Download an audiobook's transcript",
      description:
        "The whole book as one WebVTT file. 404 without a transcript; an e-book gives 400 `not_audiobook`.",
      request: { params: FileParams },
      responses: {
        200: binary("The transcript", ["text/vtt"]),
        ...errors,
      },
    }),
    (c) => {
      const { title, text } = transcriptDownload(
        c.var.db,
        c.req.valid("param").fileId,
      );
      return c.body(text, 200, {
        "content-type": "text/vtt; charset=utf-8",
        "content-disposition": attachment(`${title}.vtt`),
        "cache-control": "private, no-cache",
      });
    },
  )
  .openapi(
    createRoute({
      method: "delete",
      path: "/{fileId}/transcript",
      tags: ["Files"],
      summary: "Remove an audiobook's transcript",
      description:
        "Also succeeds when there is none. With `createdAt`, a transcript that was stored since then stays. An e-book gives 400 `not_audiobook`.",
      request: {
        params: FileParams,
        query: z.object({
          createdAt: z.coerce.number().int().optional().openapi({
            description: "The `createdAt` of the transcript the person saw",
          }),
        }),
      },
      responses: {
        204: {
          description:
            "The transcript is gone, or another one is there and stays",
        },
        ...errors,
      },
    }),
    async (c) => {
      await deleteTranscript(
        c.var.db,
        c.var.paths.audiobookDir,
        c.req.valid("param").fileId,
        c.req.valid("query").createdAt,
      );
      return c.body(null, 204);
    },
  );

const TranscriptHit = z
  .object({
    bookId: z.string(),
    fileId: z.string(),
    title: z.string(),
    authors: z.array(z.string()),
    coverUrl: z.string().nullable(),
    sha256: z.string().openapi({
      description:
        "The audiobook's, as in the library: whether a copy of it has the line at this place",
    }),
    start: z.number().int().openapi({
      description: "Milliseconds on the whole audiobook's timeline",
    }),
    text: z.string().openapi({
      description:
        "The line as plain text, with the next one when the hit runs on",
    }),
    chapter: z
      .object({ index: z.number().int(), title: z.string() })
      .nullable()
      .openapi({ description: "Null for an audiobook without chapters" }),
  })
  .openapi("TranscriptHit");

export const transcriptSearchRoutes = createRouter().openapi(
  createRoute({
    method: "get",
    path: "/search",
    tags: ["Files"],
    summary: "Search the transcripts for a line",
    description:
      "Lines with the phrase `q` come first, then those with all its words, then those with similar ones; among equals by book title, then time. Empty while `q` has fewer than three letters. Takes the filters of `GET /books`.",
    request: {
      query: z.object(libraryFilters).extend({
        q: z.string().openapi({ description: "The words remembered" }),
        fileId: z
          .string()
          .optional()
          .openapi({ description: "Only this audiobook" }),
        limit: z.coerce.number().int().min(1).max(maxHits).default(20),
      }),
    },
    responses: {
      200: json(
        z.object({ items: z.array(TranscriptHit) }),
        "The lines found, the best first",
      ),
      ...errors,
    },
  }),
  async (c) =>
    c.json(
      {
        items: await searchTranscripts(
          c.var.db,
          c.var.user.id,
          c.req.valid("query"),
        ),
      },
      200,
    ),
);
