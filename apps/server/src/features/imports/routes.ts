import { createRoute, z } from "@hono/zod-openapi";
import { catalogueErrors, errors, json } from "../../api/openapi.ts";
import { createRouter } from "../../api/router.ts";
import { readingStatuses } from "../../db/schema.ts";
import { sourceNames } from "../metadata/source.ts";
import { importSources, unreadableFields } from "./parse.ts";
import {
  applyReadingImport,
  createReadingImport,
  deleteReadingImport,
  getReadingImport,
  lookupReadingImportBatch,
  lookupStates,
} from "./service.ts";

const ImportMatch = z
  .object({
    bookId: z.string(),
    title: z.string(),
    authors: z.array(z.string()),
    isbns: z.array(z.string()),
    coverUrl: z.string().nullable(),
    thumbnailUrl: z.string().nullable(),
    reason: z.enum(["isbn", "title_author"]),
    alreadyImported: z.boolean(),
  })
  .openapi("ReadingImportMatch");

const ImportCandidate = z
  .object({
    isbn13: z.string().nullable(),
    title: z.string(),
    subtitle: z.string().nullable(),
    authors: z.array(z.string()),
    description: z.string().nullable(),
    pageCount: z.number().int().nullable(),
    publishedYear: z.number().int().nullable(),
    language: z.string().nullable(),
    coverUrl: z.string().nullable(),
    coverPreviewUrl: z.string().nullable(),
    sources: z.array(z.enum(sourceNames)),
    genreId: z.string().nullable(),
    series: z
      .object({
        id: z.string().nullable(),
        name: z.string(),
        position: z.number().nullable(),
      })
      .nullable(),
  })
  .openapi("ReadingImportCandidate");

const ReadingImportRow = z
  .object({
    index: z.number().int(),
    line: z.number().int(),
    title: z.string(),
    authors: z.array(z.string()),
    isbns: z.array(z.string()),
    pageCount: z.number().int().nullable(),
    publishedYear: z.number().int().nullable(),
    status: z.enum(readingStatuses),
    startedOn: z.string().nullable(),
    endedOn: z.string().nullable(),
    rating: z.number().int().nullable(),
    note: z.string().nullable(),
    unreadable: z.array(z.enum(unreadableFields)),
    match: ImportMatch.nullable(),
    candidate: ImportCandidate.nullable(),
    lookupState: z.enum(lookupStates),
  })
  .openapi("ReadingImportRow");

const ReadingImportPreview = z
  .object({
    id: z.string(),
    source: z.enum(importSources),
    createdAt: z.number().int(),
    rows: z.array(ReadingImportRow),
    skippedRows: z.number().int(),
    skippedLines: z.array(z.number().int()),
    pendingLookups: z.number().int(),
  })
  .openapi("ReadingImportPreview");

const LookupBatchResult = z
  .object({
    id: z.string(),
    updatedRows: z.array(ReadingImportRow),
    pendingLookups: z.number().int(),
  })
  .openapi("ReadingImportLookupResult");

const ApplyRowDecision = z.object({
  index: z.number().int().min(0),
  action: z.enum(["skip", "match", "create"]),
  bookId: z.string().optional(),
  isNew: z.boolean().optional(),
});

const ApplyResult = z
  .object({
    createdBooks: z.number().int(),
    createdReadings: z.number().int(),
    skipped: z.number().int(),
  })
  .openapi("ReadingImportApplyResult");

const ImportParams = z.object({ id: z.string() });

export const importsRoutes = createRouter()
  .openapi(
    createRoute({
      method: "post",
      path: "/reading",
      tags: ["Imports"],
      summary: "Preview a reading history CSV import",
      description:
        "Parses a Goodreads or StoryGraph CSV export and matches rows against the library without writing. Rows without a title are left out, counted in `skippedRows` and their lines listed in `skippedLines`; a row lists in `unreadable` the cells (`dates`, `pages`, `rating`) that had text which could not be read. An unrecognised file gives 400 `unsupported_import_format`.",
      request: {
        body: {
          required: true,
          content: {
            "application/json": {
              schema: z.object({ csv: z.string().min(1) }),
            },
          },
        },
      },
      responses: {
        201: json(ReadingImportPreview, "The resumable import preview"),
        ...errors,
        ...catalogueErrors,
      },
    }),
    async (c) => {
      const { csv } = c.req.valid("json");
      return c.json(await createReadingImport(c.var, c.var.user.id, csv), 201);
    },
  )
  .openapi(
    createRoute({
      method: "get",
      path: "/reading/{id}",
      tags: ["Imports"],
      summary: "Get a reading history import preview",
      description:
        "Returns the current state of an import preview so a client can resume it.",
      request: { params: ImportParams },
      responses: {
        200: json(ReadingImportPreview, "The import preview"),
        ...errors,
      },
    }),
    async (c) => {
      const { id } = c.req.valid("param");
      return c.json(
        await getReadingImport(c.var.paths, c.var.user.id, id),
        200,
      );
    },
  )
  .openapi(
    createRoute({
      method: "post",
      path: "/reading/{id}/lookup",
      tags: ["Imports"],
      summary: "Look up unmatched import rows in catalogues",
      description:
        "Enriches the next batch of pending rows via the configured metadata catalogues (rate-limited). Saves progress before returning; if catalogues are unreachable, gives 502 `metadata_unavailable`.",
      request: {
        params: ImportParams,
        body: {
          required: false,
          content: {
            "application/json": {
              schema: z.object({
                limit: z.number().int().min(1).max(25).optional(),
              }),
            },
          },
        },
      },
      responses: {
        200: json(LookupBatchResult, "The updated rows and remaining count"),
        ...errors,
        ...catalogueErrors,
      },
    }),
    async (c) => {
      const { id } = c.req.valid("param");
      const body = c.req.valid("json");
      return c.json(
        await lookupReadingImportBatch(c.var, c.var.user.id, id, body?.limit),
        200,
      );
    },
  )
  .openapi(
    createRoute({
      method: "post",
      path: "/reading/{id}/apply",
      tags: ["Imports"],
      summary: "Apply a reading history import",
      description:
        "Writes the confirmed books (without copies) and reading entries for the signed-in user. When it fails midway, the rows before stay and the preview can be applied again. Existing reading entries with the same book, status and end date are skipped. The preview is removed, unless `keep` names rows that stay open: then it keeps only those, under their old `index`. A `create` row without an ISBN joins the library's book of the same title and author, unless `isNew` says it is another. The covers of new books are downloaded after the answer.",
      request: {
        params: ImportParams,
        body: {
          required: true,
          content: {
            "application/json": {
              schema: z.object({
                rows: z.array(ApplyRowDecision),
                keep: z.array(z.number().int().min(0)).optional(),
              }),
            },
          },
        },
      },
      responses: {
        200: json(ApplyResult, "Counts of created books, readings and skips"),
        ...errors,
        ...catalogueErrors,
      },
    }),
    async (c) => {
      const { id } = c.req.valid("param");
      const { rows, keep } = c.req.valid("json");
      return c.json(
        await applyReadingImport(c.var, c.var.user.id, id, rows, keep),
        200,
      );
    },
  )
  .openapi(
    createRoute({
      method: "delete",
      path: "/reading/{id}",
      tags: ["Imports"],
      summary: "Discard a reading history import preview",
      request: { params: ImportParams },
      responses: {
        204: { description: "Preview discarded" },
        ...errors,
      },
    }),
    async (c) => {
      const { id } = c.req.valid("param");
      await deleteReadingImport(c.var.paths, c.var.user.id, id);
      return c.body(null, 204);
    },
  );
