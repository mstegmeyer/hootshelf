import { join } from "node:path";
import { createRoute, z } from "@hono/zod-openapi";
import { ApiError } from "../../api/errors.ts";
import { binary, ErrorSchema, errors, json } from "../../api/openapi.ts";
import { createRouter } from "../../api/router.ts";
import { audioMediaType } from "../audiobooks/read.ts";
import { audiobookTurn } from "../audiobooks/store.ts";
import { sendFile } from "./serve.ts";
import {
  audiobookDetail,
  downloadName,
  fileInfo,
  findFileById,
  findTrack,
  mediaTypes,
  removeFile,
} from "./service.ts";
import { inTurn } from "./turns.ts";

const FileInfo = z
  .object({
    id: z.string(),
    bookId: z.string(),
    format: z.enum(["epub", "pdf", "audio"]),
    isProtected: z.boolean(),
    missing: z.boolean(),
    url: z.string().nullable(),
    title: z.string(),
    authors: z.array(z.string()),
    pageCount: z.number().int().nullable(),
  })
  .openapi("FileInfo");

const AudiobookDetail = z
  .object({
    fileId: z.string(),
    bookId: z.string(),
    duration: z.number().int().openapi({ description: "Milliseconds" }),
    tracks: z.array(
      z.object({
        position: z.number().int(),
        title: z.string(),
        duration: z.number().int().openapi({ description: "Milliseconds" }),
        size: z.number().int(),
        url: z.string(),
      }),
    ),
    chapters: z.array(
      z.object({
        position: z.number().int(),
        title: z.string(),
        start: z
          .number()
          .int()
          .openapi({ description: "Milliseconds on the whole audiobook" }),
      }),
    ),
  })
  .openapi("AudiobookDetail");

const FileParams = z.object({ fileId: z.string() });

const ranged = {
  304: { description: "Unchanged since the `If-None-Match` ETag" },
  416: { description: "The range lies beyond the end of the file" },
};

const sending = (types: string[]) => ({
  200: binary("The whole file", types),
  206: binary("The range asked for", types),
  ...ranged,
});

const rangeHelp =
  "Answers a `Range` header with 206 and that part, and carries the file's SHA-256 as its ETag: `If-Range` with another ETag gets the whole file, `If-None-Match` with this one 304.";

export const filesRoutes = createRouter()
  .openapi(
    createRoute({
      method: "get",
      path: "/{fileId}",
      tags: ["Files"],
      summary: "Download an e-book file",
      description: `The address is the file's \`url\`. ${rangeHelp} An audiobook is fetched track by track through \`GET /files/{fileId}/tracks\`; asking for it here gives 400 \`is_audiobook\`.`,
      request: { params: FileParams },
      responses: {
        ...sending(Object.values(mediaTypes)),
        ...errors,
      },
    }),
    async (c) => {
      const file = findFileById(c.var.db, c.req.valid("param").fileId);
      if (file.format === "audio") {
        throw new ApiError(
          400,
          "is_audiobook",
          "An audiobook is fetched track by track",
        );
      }
      return sendFile(c, {
        path: join(c.var.paths.ebookDir, file.path),
        type: mediaTypes[file.format],
        sha256: file.sha256,
        name: downloadName(file.path),
      });
    },
  )
  .openapi(
    createRoute({
      method: "get",
      path: "/{fileId}/info",
      tags: ["Files"],
      summary: "Metadata for a stored file and its book",
      request: { params: FileParams },
      responses: {
        200: json(FileInfo, "The file and its book"),
        ...errors,
      },
    }),
    (c) =>
      c.json(fileInfo(c.var.db, c.var.paths, c.req.valid("param").fileId), 200),
  )
  .openapi(
    createRoute({
      method: "get",
      path: "/{fileId}/tracks",
      tags: ["Files"],
      summary: "List the tracks and chapters of an audiobook",
      description:
        "An e-book has no tracks: asking for its tracks gives 400 `not_audiobook`.",
      request: { params: FileParams },
      responses: {
        200: json(AudiobookDetail, "Tracks and chapters"),
        ...errors,
      },
    }),
    (c) => c.json(audiobookDetail(c.var.db, c.req.valid("param").fileId), 200),
  )
  .openapi(
    createRoute({
      method: "get",
      path: "/{fileId}/tracks/{position}",
      tags: ["Files"],
      summary: "Play or download a track of an audiobook",
      description: `The address is the track's \`url\`. ${rangeHelp}`,
      request: {
        params: FileParams.extend({
          position: z.coerce.number().int().min(0),
        }),
      },
      responses: {
        ...sending(["audio/mpeg", "audio/mp4"]),
        ...errors,
      },
    }),
    async (c) => {
      const { fileId, position } = c.req.valid("param");
      const { db, paths } = c.var;
      const { bookId } = findFileById(db, fileId);
      // Looked up in its turn, as a move gives tracks other paths, and one
      // the path that another had.
      return inTurn(audiobookTurn(bookId), () => {
        const track = findTrack(db, fileId, position);
        return sendFile(c, {
          path: join(paths.audiobookDir, track.path),
          type: audioMediaType(track.path),
          sha256: track.sha256,
        });
      });
    },
  )
  .openapi(
    createRoute({
      method: "delete",
      path: "/{fileId}",
      tags: ["Files"],
      summary: "Remove a file",
      description:
        "Deletes an e-book file, or an audiobook's files with everything else in its folder, from disk (if they are still there) and from the catalogue. Removing the book's last copy or file deletes the book unless reading or loan records refer to it; `bookKept` tells which happened, and `bookInLibrary` whether the book still has a copy or a file. With `createdAt`, a file that was replaced since then stays, and with `missing`, one that is on the disk; `removed` is then false. With `missing`, 503 `folder_unavailable` while the folder of all e-books or audiobooks is away, or empty although it should hold others too, as when a network disk is not mounted; nothing is removed then.",
      request: {
        params: FileParams,
        query: z.object({
          createdAt: z.coerce.number().int().optional().openapi({
            description:
              "The `createdAt` of the file the person saw, since one stored in its place keeps the id",
          }),
          missing: z.enum(["true", "false"]).optional().openapi({
            description:
              "Only remove an entry of which nothing is on the disk any more, as it can come back after the person saw it `missing`; of an audiobook, not even one track",
          }),
        }),
      },
      responses: {
        200: json(
          z.object({
            removed: z.boolean(),
            bookKept: z.boolean(),
            bookInLibrary: z.boolean(),
          }),
          "The file is gone, or is not the expected one and stays",
        ),
        ...errors,
        503: json(ErrorSchema, "The folder with the files cannot be reached"),
      },
    }),
    async (c) => {
      const file = findFileById(c.var.db, c.req.valid("param").fileId);
      const { createdAt, missing } = c.req.valid("query");
      const { db, paths } = c.var;
      return c.json(
        await removeFile(db, paths, c.var.clock, file.bookId, file.id, {
          createdAt,
          missing: missing === "true",
        }),
        200,
      );
    },
  );
