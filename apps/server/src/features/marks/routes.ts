import { createRoute, z } from "@hono/zod-openapi";
import {
  highlightColours,
  maxDuration,
  maxMarkLocator,
  maxMarkNote,
  parseEpubPlace,
} from "@hootshelf/core";
import { errors, json } from "../../api/openapi.ts";
import { createRouter } from "../../api/router.ts";
import { fileFormats, markKinds } from "../../db/schema.ts";
import { recountMarks } from "./recount.ts";
import {
  allMarks,
  deleteMark,
  isPlace,
  listMarks,
  saveMark,
  sharedHighlights,
} from "./service.ts";

const Time = z.number().int().min(0).max(maxDuration);

const Format = z.enum(fileFormats);

const Kind = z.enum(markKinds);

const Colour = z.enum(highlightColours);

const Highlights = z.enum(["true", "false"]).optional().openapi({
  description:
    "Highlights too; without it the list has bookmarks only, as apps without highlights expect",
});

const Mark = z
  .object({
    id: z.string(),
    bookId: z.string(),
    fileId: z.string().nullable().openapi({
      description: "The file it was set in; null once that file is deleted",
    }),
    format: Format,
    kind: Kind,
    colour: Colour.nullable().openapi({ description: "A highlight's" }),
    shared: z.boolean().openapi({
      description: "Whether the household sees this highlight",
    }),
    locator: z.string().openapi({
      description:
        "An EPUB's Readium locator, whose text is the file's `textContent`: a highlight's passage, or the start of a bookmark's page; a PDF's page index; an audiobook's chapter title and time in the chapter",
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

const Known = z.string().optional().openapi({
  description: "The `hash` of the list the client has",
});

const SharedHighlight = z
  .object({
    id: z.string(),
    userId: z.string(),
    userName: z.string(),
    bookId: z.string(),
    colour: Colour,
    passage: z.string(),
    chapter: z.string().nullable(),
    note: z.string().nullable(),
  })
  .openapi("SharedHighlight");

const MarkInput = z
  .object({
    bookId: z.string(),
    format: Format,
    kind: Kind.optional().openapi({ description: "Left out, a bookmark" }),
    colour: Colour.nullable().optional(),
    shared: z.boolean().optional(),
    locator: z.string().min(1).max(maxMarkLocator),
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
    const highlight = input.kind === "highlight";
    const passage =
      input.format === "epub" &&
      parseEpubPlace(input.locator)?.text.highlight.trim();
    if (highlight && !passage) {
      context.addIssue({
        code: "custom",
        path: ["kind"],
        message: "A highlight is a passage of an EPUB",
      });
    }
    if (highlight ? !input.colour : input.colour || input.shared) {
      context.addIssue({
        code: "custom",
        path: ["colour"],
        message: "A highlight, and no bookmark, has a colour and can be shared",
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
    request: {
      params: z.object({ bookId: z.string() }),
      query: z.object({ highlights: Highlights }),
    },
    responses: {
      200: json(z.object({ items: z.array(Mark) }), "Oldest first"),
      ...errors,
    },
  }),
  (c) =>
    c.json(
      {
        items: listMarks(c.var.db, c.var.user.id, {
          bookId: c.req.valid("param").bookId,
          highlights: c.req.valid("query").highlights === "true",
        }),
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
        query: z.object({ known: Known, highlights: Highlights }),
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
    (c) => {
      const { known, highlights } = c.req.valid("query");
      return c.json(
        allMarks(c.var.db, c.var.user.id, {
          known,
          highlights: highlights === "true",
        }),
        200,
      );
    },
  )
  .openapi(
    createRoute({
      method: "get",
      path: "/shared",
      tags: ["Bookmarks"],
      summary: "The highlights others share with the household",
      request: {
        query: z.object({ known: Known, bookId: z.string().optional() }),
      },
      responses: {
        200: json(
          z.object({
            hash: z.string(),
            items: z.array(SharedHighlight).nullable().openapi({
              description: "Null when the list is still the one of `known`",
            }),
          }),
          "By book and person, each in book order, and its hash",
        ),
        ...errors,
      },
    }),
    (c) =>
      c.json(
        sharedHighlights(c.var.db, c.var.user.id, c.req.valid("query")),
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
    (c) => {
      const { db, paths, user } = c.var;
      const { id } = c.req.valid("param");
      const saved = saveMark(db, user.id, id, c.req.valid("json"));
      if (saved.format === "epub") {
        void recountMarks(db, paths, saved.bookId).catch((error) =>
          console.warn(`Bookmarks not counted again: ${error}`),
        );
      }
      return c.json(saved, 200);
    },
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
