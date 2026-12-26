import { createRoute, z } from "@hono/zod-openapi";
import {
  checkPattern,
  maxPatternLength,
  type PatternKind,
} from "@hootshelf/core";
import { requireAdmin } from "../../api/guards.ts";
import { errors, json } from "../../api/openapi.ts";
import { createRouter } from "../../api/router.ts";
import {
  getFilePatternSettings,
  previewFilePatterns,
  updateFilePatterns,
} from "./settings.ts";

const pattern = (kind: PatternKind, description: string) =>
  z
    .string()
    .superRefine((value, context) => {
      const problem = checkPattern(kind, value);
      if (!problem) return;
      context.addIssue({
        code: "custom",
        message: problem.code,
        params: { code: "invalid_pattern" },
      });
    })
    .openapi({ description, maxLength: maxPatternLength });

const FilePatternsSchema = z
  .object({
    ebook: pattern("ebook", "Names an e-book"),
    audiobook: pattern("audiobook", "Names an audiobook in a single file"),
    tracks: pattern("tracks", "Names each file of an audiobook in several"),
  })
  .openapi("FilePatterns", {
    description: `Complete paths below the e-book or audiobook folder, without the file ending, such as \`{author_sort}/{title}\`. At most ${maxPatternLength} characters each.`,
  });

const FilePatternSettingsSchema = z
  .object({
    patterns: FilePatternsSchema,
    moving: z
      .object({ done: z.number().int(), total: z.number().int() })
      .nullable()
      .openapi({
        description:
          "While files are moving, how many e-books and audiobooks have been moved of those found so far; an audiobook counts once, whatever its files. Null otherwise",
      }),
    notMoved: z.number().int().openapi({
      description:
        "How many e-books and audiobooks the last finished run could not bring to their places; the server's log says why",
    }),
  })
  .openapi("FilePatternSettings");

const FileMovesSchema = z
  .object({
    ebooks: z.number().int().openapi({ description: "E-book files to move" }),
    audiobooks: z.number().int().openapi({ description: "Audiobooks to move" }),
    example: z.object({ from: z.string(), to: z.string() }).nullable().openapi({
      description:
        "One of the moves, with paths below the e-book or audiobook folder; of an audiobook in several files, the first of its files that changes. Null when nothing would move",
    }),
  })
  .openapi("FileMoves");

const body = {
  required: true,
  content: { "application/json": { schema: FilePatternsSchema } },
};

const router = createRouter();
router.use(requireAdmin);

export const filePatternsRoutes = router
  .openapi(
    createRoute({
      method: "get",
      path: "/",
      tags: ["File patterns"],
      summary: "Get the file patterns",
      description:
        "Returns the patterns that stored books are named by, and how far the files have followed them.",
      responses: {
        200: json(FilePatternSettingsSchema, "The patterns"),
        ...errors,
      },
    }),
    (c) => c.json(getFilePatternSettings(c.var.db), 200),
  )
  .openapi(
    createRoute({
      method: "put",
      path: "/",
      tags: ["File patterns"],
      summary: "Save file patterns",
      description:
        "Stores the patterns and moves all stored files to their new places in the background. Saving the stored patterns moves nothing, unless files are left out of place from an earlier run. Answers 400 `invalid_pattern` for a pattern that breaks the rules, 409 `files_moving` while files are moving, and 403 `demo_locked` in demo mode.",
      request: { body },
      responses: {
        200: json(FilePatternSettingsSchema, "The saved patterns"),
        ...errors,
      },
    }),
    (c) => c.json(updateFilePatterns(c.var, c.req.valid("json")), 200),
  )
  .openapi(
    createRoute({
      method: "post",
      path: "/moves",
      tags: ["File patterns"],
      summary: "Preview the moves of file patterns",
      description:
        "Tells which files saving these patterns would move, without storing or moving anything. Missing files are not counted. Answers 400 `invalid_pattern` for a pattern that breaks the rules.",
      request: { body },
      responses: {
        200: json(FileMovesSchema, "The files that would move"),
        ...errors,
      },
    }),
    async (c) =>
      c.json(await previewFilePatterns(c.var, c.req.valid("json")), 200),
  );
