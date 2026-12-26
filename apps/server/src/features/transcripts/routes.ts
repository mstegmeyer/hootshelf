import { createRoute, z } from "@hono/zod-openapi";
import { limitBody } from "../../api/body-limit.ts";
import { ApiError } from "../../api/errors.ts";
import { binary, errors, fileErrors, json } from "../../api/openapi.ts";
import { createRouter } from "../../api/router.ts";
import { libraryFilters } from "../books/routes.ts";
import { requireRoom } from "../demo/limits.ts";
import { attachment } from "../files/serve.ts";
import { maxHits } from "./line-search.ts";
import {
  deleteTranscript,
  searchTranscripts,
  transcriptDownload,
  transcriptState,
  uploadTranscript,
} from "./service.ts";

/** About 100 hours of audio. */
const maxTranscriptBytes = 10 * 1024 * 1024;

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
      })
      .nullable(),
  })
  .openapi("TranscriptState");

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
        "Also succeeds when there is none. An e-book gives 400 `not_audiobook`.",
      request: { params: FileParams },
      responses: {
        204: { description: "The audiobook has no transcript" },
        ...errors,
      },
    }),
    async (c) => {
      await deleteTranscript(
        c.var.db,
        c.var.paths.audiobookDir,
        c.req.valid("param").fileId,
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
