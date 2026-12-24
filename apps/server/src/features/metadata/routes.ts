import { createRoute, z } from "@hono/zod-openapi";
import { normalizeIsbn } from "@hootshelf/core";
import { ApiError } from "../../api/errors.ts";
import {
  catalogueErrors,
  ErrorSchema,
  errors,
  json,
} from "../../api/openapi.ts";
import { createRouter } from "../../api/router.ts";
import { createMatcher } from "../books/matches.ts";
import { BookMatch } from "../books/routes.ts";
import { resolveCatalogues } from "../catalogues/service.ts";
import { withGuesses } from "./guesses.ts";
import { lookupIsbn, searchBooks } from "./service.ts";
import { sourceNames } from "./source.ts";
import { resolveBookUrl } from "./url.ts";

export const Candidate = z
  .object({
    isbn13: z.string().nullable(),
    title: z.string(),
    subtitle: z.string().nullable(),
    authors: z.array(z.string()),
    description: z.string().nullable(),
    pageCount: z.number().int().nullable(),
    publishedYear: z.number().int().nullable(),
    publisher: z.string().nullable(),
    language: z.string().nullable().openapi({ description: "BCP 47" }),
    coverUrl: z.string().nullable().openapi({
      description: "Sent back when the book is added, so the server stores it",
    }),
    coverPreviewUrl: z.string().nullable().openapi({
      description:
        "`coverUrl` when a browser can load it; null for a cover only the server can fetch",
    }),
    sources: z.array(z.enum(sourceNames)),
    matches: z.array(BookMatch).openapi({
      description:
        "Books of the library this may be: the one with its ISBN, then those with the same title and first author. Add to one through its own routes, or create a new book with `POST /books`.",
    }),
    genreId: z.string().nullable().openapi({
      description:
        "The built-in genre the sources' categories point to; null when they leave it unclear or a book of the library has the ISBN",
    }),
    format: z.enum(["paperback", "hardcover"]).nullable().openapi({
      description:
        "The binding the sources state, for a copy; null when they say nothing or disagree",
    }),
    series: z
      .object({
        id: z.string().nullable().openapi({
          description:
            "The matching existing series's id (same folded name), or null to offer creating one",
        }),
        name: z.string(),
        position: z.number().nullable(),
      })
      .nullable()
      .openapi({
        description: "The series the sources state, if any",
      }),
  })
  .openapi("MetadataCandidate");

const unavailableError = () =>
  new ApiError(
    502,
    "metadata_unavailable",
    "No metadata source could be reached",
  );

export const metadataRoutes = createRouter()
  .openapi(
    createRoute({
      method: "get",
      path: "/isbn/{isbn}",
      tags: ["Metadata"],
      summary: "Look up a book by ISBN",
      description:
        "`matches` names the books of the library it may be, with what the household has of each, so that a client can choose between adding to one of them and `POST /books`.",
      request: { params: z.object({ isbn: z.string() }) },
      responses: {
        200: json(Candidate, "The combined metadata of all sources"),
        ...errors,
        400: json(ErrorSchema, "Invalid ISBN"),
        404: json(ErrorSchema, "No source knows this ISBN"),
        ...catalogueErrors,
      },
    }),
    async (c) => {
      const isbn13 = normalizeIsbn(c.req.valid("param").isbn);
      if (!isbn13) throw new ApiError(400, "invalid_isbn", "Not a valid ISBN");
      const catalogues = resolveCatalogues(c.var.db, c.var.config.catalogues);
      const result = await lookupIsbn(catalogues, isbn13);
      if (result === "unavailable") throw unavailableError();
      if (result === "not_found") {
        throw new ApiError(
          404,
          "metadata_not_found",
          "No source knows this ISBN",
        );
      }
      return c.json(
        withGuesses(
          c.var.db,
          catalogues,
          createMatcher(c.var.db, c.var.user.id),
          result,
        ),
        200,
      );
    },
  )
  .openapi(
    createRoute({
      method: "get",
      path: "/search",
      tags: ["Metadata"],
      summary: "Search books by title or author",
      description:
        "Each result's `matches` names the books of the library it may be, as for `GET /metadata/isbn/{isbn}`.",
      request: {
        query: z.object({ q: z.string().trim().min(1).max(200) }),
      },
      responses: {
        200: json(z.object({ items: z.array(Candidate) }), "Candidates"),
        ...errors,
        ...catalogueErrors,
      },
    }),
    async (c) => {
      const catalogues = resolveCatalogues(c.var.db, c.var.config.catalogues);
      const result = await searchBooks(catalogues, c.req.valid("query").q);
      if (result === "unavailable") throw unavailableError();
      const match = createMatcher(c.var.db, c.var.user.id);
      const items = result.map((found) =>
        withGuesses(c.var.db, catalogues, match, found),
      );
      return c.json({ items }, 200);
    },
  )
  .openapi(
    createRoute({
      method: "get",
      path: "/url",
      tags: ["Metadata"],
      summary: "Extract an ISBN or title from a bookshop URL",
      description:
        "Follows redirects and inspects the page's structured metadata to find an ISBN-13 or a fallback search query.",
      request: {
        query: z.object({ url: z.string().trim().min(1).max(2000) }),
      },
      responses: {
        200: json(
          z
            .object({
              isbn13: z.string().nullable(),
              query: z.string().nullable(),
            })
            .openapi("UrlMetadata"),
          "Extracted ISBN and/or fallback search query",
        ),
        ...errors,
        400: json(ErrorSchema, "Invalid or disallowed URL"),
      },
    }),
    async (c) => {
      const result = await resolveBookUrl(c.req.valid("query").url);
      return c.json(result, 200);
    },
  );
