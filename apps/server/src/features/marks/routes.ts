import { createRoute, z } from "@hono/zod-openapi";
import { maxDuration, maxMarkNote } from "@hootshelf/core";
import { errors, json } from "../../api/openapi.ts";
import { createRouter } from "../../api/router.ts";
import { fileFormats } from "../../db/schema.ts";
import {
  allMarks,
  deleteMark,
  isPlace,
  listMarks,
  saveMark,
} from "./service.ts";

// An EPUB's locator carries text from around the place.
const maxLocatorLength = 65_536;

const Time = z.number().int().min(0).max(maxDuration);

const Format = z.enum(fileFormats);

const Mark = z
  .object({
    id: z.string(),
    bookId: z.string(),
    fileId: z.string().nullable().openapi({
      description: "The file it was set in; null once that file is deleted",
    }),
    format: Format,
    locator: z.string().openapi({
      description:
        "An EPUB's Readium locator, whose text is the page's `textContent`; a PDF's page index; an audiobook's chapter title and time in the chapter",
    }),
    time: z.number().int().nullable().openapi({
      description: "Where in the audiobook, in milliseconds",
    }),
    duration: z.number().int().nullable().openapi({
      description: "The audiobook's length when the bookmark was set",
    }),
    note: z.string().nullable(),
    found: z.boolean().openapi({
      description:
        "False when the book's file was replaced by one that does not have the place",
    }),
    createdAt: z.number().int(),
    updatedAt: z.number().int(),
  })
  .openapi("Bookmark");

const MarkInput = z
  .object({
    bookId: z.string(),
    format: Format,
    locator: z.string().min(1).max(maxLocatorLength),
    time: Time.nullable().optional(),
    duration: Time.nullable().optional(),
    note: z.string().max(maxMarkNote).nullable().optional(),
    found: z.boolean().optional().openapi({
      description: "False to bring back a bookmark whose place was not found",
    }),
  })
  .superRefine((input, context) => {
    if (!isPlace(input.format, input.locator)) {
      context.addIssue({
        code: "custom",
        path: ["locator"],
        message: "Not a place in such a file",
      });
    }
    const timed = input.time != null && input.duration != null;
    const untimed = input.time == null && input.duration == null;
    if (input.format === "audio" ? !timed : !untimed) {
      context.addIssue({
        code: "custom",
        path: ["time"],
        message: "An audiobook's bookmark, and no other, has time and duration",
      });
    }
  });

const Id = z.object({ id: z.uuid() });

/** `GET /books/{bookId}/marks`, mounted with the books. */
export const bookMarksRoutes = createRouter().openapi(
  createRoute({
    method: "get",
    path: "/{bookId}/marks",
    tags: ["Bookmarks"],
    summary: "Your bookmarks in a book",
    request: { params: z.object({ bookId: z.string() }) },
    responses: {
      200: json(z.object({ items: z.array(Mark) }), "Oldest first"),
      ...errors,
    },
  }),
  (c) =>
    c.json(
      {
        items: listMarks(c.var.db, c.var.user.id, c.req.valid("param").bookId),
      },
      200,
    ),
);

export const marksRoutes = createRouter()
  .openapi(
    createRoute({
      method: "get",
      path: "/",
      tags: ["Bookmarks"],
      summary: "All your bookmarks, for a device that keeps a copy",
      request: {
        query: z.object({
          known: z.string().optional().openapi({
            description: "The `hash` of the list the client has",
          }),
        }),
      },
      responses: {
        200: json(
          z.object({
            hash: z.string(),
            items: z.array(Mark).nullable().openapi({
              description: "Null when the list is still the one of `known`",
            }),
          }),
          "The list and its hash",
        ),
        ...errors,
      },
    }),
    (c) =>
      c.json(
        allMarks(c.var.db, c.var.user.id, c.req.valid("query").known),
        200,
      ),
  )
  .openapi(
    createRoute({
      method: "put",
      path: "/{id}",
      tags: ["Bookmarks"],
      summary: "Set a bookmark, or change its note",
      description:
        "The client makes the id, so sending a bookmark again adds nothing. For an existing one only `note` changes.",
      request: {
        params: Id,
        body: {
          required: true,
          content: { "application/json": { schema: MarkInput } },
        },
      },
      responses: { 200: json(Mark, "What is stored"), ...errors },
    }),
    (c) =>
      c.json(
        saveMark(
          c.var.db,
          c.var.user.id,
          c.req.valid("param").id,
          c.req.valid("json"),
        ),
        200,
      ),
  )
  .openapi(
    createRoute({
      method: "delete",
      path: "/{id}",
      tags: ["Bookmarks"],
      summary: "Remove a bookmark",
      request: { params: Id },
      responses: { 204: { description: "It is gone" }, ...errors },
    }),
    (c) => {
      deleteMark(c.var.db, c.var.user.id, c.req.valid("param").id);
      return c.body(null, 204);
    },
  );
