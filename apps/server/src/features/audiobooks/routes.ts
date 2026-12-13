import { createReadStream } from "node:fs";
import { dirname, join } from "node:path";
import { Readable } from "node:stream";
import { createRoute, z } from "@hono/zod-openapi";
import { asc, eq } from "drizzle-orm";
import { ApiError } from "../../api/errors.ts";
import { errors, fileErrors, json } from "../../api/openapi.ts";
import { createRouter } from "../../api/router.ts";
import { audioChapter, audioTrack, bookFile } from "../../db/schema.ts";
import { assertRoom, demoMaxFileBytes } from "../demo/limits.ts";
import { audioMediaType } from "./read.ts";
import { byteRange } from "./serve.ts";
import {
  discardStaged,
  listImport,
  readStaged,
  stagedCover,
} from "./staged.ts";
import {
  appendPiece,
  createUpload,
  maxTrackBytes,
  uploadState,
} from "./uploads.ts";

const ImportItem = z
  .object({
    id: z.string(),
    name: z.string(),
    files: z.number().int(),
    size: z.number().int(),
    duration: z.number().int().openapi({ description: "Milliseconds" }),
  })
  .openapi("ImportItem");

const StagedAudiobook = z
  .object({
    id: z.string(),
    name: z.string(),
    size: z.number().int(),
    duration: z.number().int().openapi({ description: "Milliseconds" }),
    tracks: z.number().int(),
    chapters: z.number().int(),
    candidate: z.object({
      title: z.string(),
      authors: z.array(z.string()),
      publishedYear: z.number().int().nullable(),
    }),
    coverUrl: z.string().nullable(),
  })
  .openapi("StagedAudiobook");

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

const StagedParams = z.object({ id: z.string() });

const UploadState = z
  .object({
    files: z.array(
      z.object({
        name: z.string(),
        size: z.number().int(),
        complete: z.boolean(),
      }),
    ),
  })
  .openapi("AudiobookUploadState");

const PieceQuery = z.object({
  name: z.string().min(1).max(1000),
  offset: z.coerce.number().int().min(0),
  total: z.coerce.number().int().min(0),
});

const router = createRouter();

// Images are not JSON, so this route stays outside the typed client.
router.get("/staged/:id/cover", async (c) => {
  const staged = await readStaged(
    c.var.db,
    c.var.audiobookDir,
    c.req.param("id"),
  );
  const cover = await stagedCover(staged);
  if (!cover) {
    throw new ApiError(404, "not_found", "The audiobook has no cover");
  }
  return c.body(Buffer.from(cover.bytes), 200, {
    "content-type": cover.type,
    "cache-control": "private, max-age=86400",
  });
});

router.get("/:fileId/tracks/:position", async (c) => {
  const { fileId, position } = c.req.param();
  const found = c.var.db
    .select({ track: audioTrack, folder: bookFile.path })
    .from(audioTrack)
    .innerJoin(bookFile, eq(bookFile.id, audioTrack.fileId))
    .where(eq(audioTrack.fileId, fileId))
    .all()
    .find((row) => String(row.track.position) === position);
  if (!found) throw new ApiError(404, "not_found", "The track does not exist");
  const { track } = found;
  const file = join(c.var.audiobookDir, found.folder, track.path);
  const range = byteRange(c.req.header("range"), track.size);
  if (range === "unsatisfiable") {
    return c.body(null, 416, { "content-range": `bytes */${track.size}` });
  }
  const bounds = range === "all" ? undefined : range;
  const stream = createReadStream(file, bounds);
  await new Promise<void>((resolve, reject) => {
    stream.once("open", () => resolve());
    stream.once("error", () =>
      reject(new ApiError(404, "not_found", "The file is missing")),
    );
  });
  const headers = {
    "accept-ranges": "bytes",
    "content-type": audioMediaType(track.path),
    "cache-control": "private, max-age=86400",
    etag: `"${track.sha256}"`,
  };
  const body = Readable.toWeb(stream) as ReadableStream;
  if (!bounds) {
    return c.body(body, 200, {
      ...headers,
      "content-length": String(track.size),
    });
  }
  return c.body(body, 206, {
    ...headers,
    "content-length": String(bounds.end - bounds.start + 1),
    "content-range": `bytes ${bounds.start}-${bounds.end}/${track.size}`,
  });
});

export const audiobooksRoutes = router
  .openapi(
    createRoute({
      method: "get",
      path: "/import",
      tags: ["Audiobooks"],
      summary: "List what waits in the import folder",
      description:
        "Folders and single audio files in `_import` inside the audiobook folder. Hidden entries and entries without audio are left out.",
      responses: {
        200: json(z.object({ items: z.array(ImportItem) }), "The entries"),
        ...errors,
      },
    }),
    async (c) => c.json({ items: await listImport(c.var.audiobookDir) }, 200),
  )
  .openapi(
    createRoute({
      method: "post",
      path: "/uploads",
      tags: ["Audiobooks"],
      summary: "Start an upload of an audiobook",
      description:
        "Returns a staged id to send the files to and, once they are all there, to add through `POST /books` with `upload`. Uploads that nothing has touched for a day are deleted when a new one starts.",
      responses: {
        201: json(z.object({ id: z.string() }), "The upload"),
        ...errors,
      },
    }),
    async (c) => c.json({ id: await createUpload(c.var.audiobookDir) }, 201),
  )
  .openapi(
    createRoute({
      method: "get",
      path: "/uploads/{id}",
      tags: ["Audiobooks"],
      summary: "List what an upload holds",
      description:
        "A file that is `complete: false` holds `size` bytes so far; continue it from there.",
      request: { params: StagedParams },
      responses: { 200: json(UploadState, "The files"), ...errors },
    }),
    async (c) =>
      c.json(
        await uploadState(c.var.audiobookDir, c.req.valid("param").id),
        200,
      ),
  )
  .openapi(
    createRoute({
      method: "put",
      path: "/uploads/{id}/files",
      tags: ["Audiobooks"],
      summary: "Send a piece of a file of an upload",
      description:
        "The body is the piece as raw bytes (up to 16 MB). `name` is the file's path inside the audiobook, `/`-separated; `offset` must be the size the server holds, else 409 `offset_mismatch` with `error.size` to continue from; while another piece of the file is still arriving, 409 `piece_in_progress`, also with `error.size`. `total` is the file's size. The file is complete when `size` reaches `total`. An upload holds up to 500 files, 409 `too_many_files` beyond.",
      request: {
        params: StagedParams,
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
      if (c.var.demo) {
        await assertRoom([
          dirname(c.var.db.$client.name),
          c.var.ebookDir,
          c.var.audiobookDir,
        ]);
      }
      const { id } = c.req.valid("param");
      const { name, offset, total } = c.req.valid("query");
      const stored = await appendPiece(
        c.var.audiobookDir,
        id,
        name,
        { offset, total },
        c.req.raw.body ?? new Blob([]).stream(),
        c.var.demo ? demoMaxFileBytes : maxTrackBytes,
      );
      return c.json(stored, 200);
    },
  )
  .openapi(
    createRoute({
      method: "get",
      path: "/staged/{id}",
      tags: ["Audiobooks"],
      summary: "Inspect an audiobook that waits to be added",
      request: { params: StagedParams },
      responses: { 200: json(StagedAudiobook, "What it holds"), ...errors },
    }),
    async (c) => {
      const { id } = c.req.valid("param");
      const staged = await readStaged(c.var.db, c.var.audiobookDir, id);
      return c.json(
        {
          id,
          name: staged.name,
          size: staged.layout.size,
          duration: staged.layout.duration,
          tracks: staged.layout.tracks.length,
          chapters: staged.layout.chapters.length,
          candidate: staged.candidate,
          coverUrl: staged.coverFile
            ? `/api/v1/audiobooks/staged/${id}/cover`
            : null,
        },
        200,
      );
    },
  )
  .openapi(
    createRoute({
      method: "delete",
      path: "/staged/{id}",
      tags: ["Audiobooks"],
      summary: "Discard an audiobook that waits to be added",
      description: "An entry of the import folder is left where it is.",
      request: { params: StagedParams },
      responses: { 204: { description: "Discarded" }, ...errors },
    }),
    async (c) => {
      await discardStaged(c.var.audiobookDir, c.req.valid("param").id);
      return c.body(null, 204);
    },
  )
  .openapi(
    createRoute({
      method: "get",
      path: "/{fileId}",
      tags: ["Audiobooks"],
      summary: "List the tracks and chapters of a stored audiobook",
      request: { params: z.object({ fileId: z.string() }) },
      responses: {
        200: json(AudiobookDetail, "Tracks and chapters"),
        ...errors,
      },
    }),
    async (c) => {
      const { fileId } = c.req.valid("param");
      const [file] = c.var.db
        .select()
        .from(bookFile)
        .where(eq(bookFile.id, fileId))
        .all();
      if (file?.format !== "audio") {
        throw new ApiError(404, "not_found", "The audiobook does not exist");
      }
      const tracks = c.var.db
        .select()
        .from(audioTrack)
        .where(eq(audioTrack.fileId, fileId))
        .orderBy(asc(audioTrack.position))
        .all();
      const chapters = c.var.db
        .select()
        .from(audioChapter)
        .where(eq(audioChapter.fileId, fileId))
        .orderBy(asc(audioChapter.position))
        .all();
      return c.json(
        {
          fileId,
          bookId: file.bookId,
          duration: tracks.reduce((sum, t) => sum + t.duration, 0),
          tracks: tracks.map((t) => ({
            position: t.position,
            title: t.title,
            duration: t.duration,
            size: t.size,
            url: `/api/v1/audiobooks/${fileId}/tracks/${t.position}`,
          })),
          chapters: chapters.map((ch) => ({
            position: ch.position,
            title: ch.title,
            start: ch.start,
          })),
        },
        200,
      );
    },
  );
