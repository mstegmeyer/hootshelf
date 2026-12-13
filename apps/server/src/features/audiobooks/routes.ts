import { readFile } from "node:fs/promises";
import { createRoute, z } from "@hono/zod-openapi";
import { ApiError } from "../../api/errors.ts";
import { errors, json } from "../../api/openapi.ts";
import { createRouter } from "../../api/router.ts";
import { coverOf } from "./read.ts";
import { discardStaged, imageType, listImport, readStaged } from "./staged.ts";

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

const StagedParams = z.object({ id: z.string() });

const router = createRouter();

// Images are not JSON, so this route stays outside the typed client.
router.get("/staged/:id/cover", async (c) => {
  const staged = await readStaged(
    c.var.db,
    c.var.audiobookDir,
    c.req.param("id"),
  );
  if (!staged.coverFile) {
    throw new ApiError(404, "not_found", "The audiobook has no cover");
  }
  const embedded = await coverOf(staged.coverFile).catch(() => null);
  const [bytes, type] = embedded
    ? [embedded.bytes, embedded.type]
    : [
        new Uint8Array(await readFile(staged.coverFile)),
        imageType(staged.coverFile),
      ];
  return c.body(Buffer.from(bytes), 200, {
    "content-type": type,
    "cache-control": "private, max-age=86400",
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
  );
