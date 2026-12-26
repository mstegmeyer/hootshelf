import { createRoute, z } from "@hono/zod-openapi";
import { limitBody } from "../../api/body-limit.ts";
import { ApiError } from "../../api/errors.ts";
import { binary, errors, fileErrors, json } from "../../api/openapi.ts";
import { createRouter } from "../../api/router.ts";
import { requireRoom } from "../demo/limits.ts";
import { attachment } from "../files/serve.ts";
import {
  deleteTranscript,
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
      .object({ createdAt: z.number().int(), lines: z.number().int() })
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
    (c) =>
      c.json(
        uploadTranscript(
          c.var.db,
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
    (c) => {
      deleteTranscript(c.var.db, c.req.valid("param").fileId);
      return c.body(null, 204);
    },
  );
