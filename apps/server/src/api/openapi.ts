import { z } from "@hono/zod-openapi";
import { isTimeZone } from "@hootshelf/core";
import { maxBodyBytes } from "./body-limit.ts";
import { errorCodes } from "./errors.ts";

export const ErrorSchema = z
  .object({
    error: z.object({
      code: z.enum(errorCodes).openapi({
        description:
          "What went wrong, for clients to act on; `message` is English text for people",
      }),
      message: z.string(),
      bookId: z.string().optional().openapi({
        description:
          "The book the request ran into, for `isbn_taken`, `duplicate_file` and `format_exists`",
      }),
      size: z.number().int().optional().openapi({
        description:
          "The bytes the server holds of the file, for `piece_in_progress` and `offset_mismatch`",
      }),
      page: z.number().int().optional().openapi({
        description:
          "The highest page logged for the book, for `beyond_last_page` of `PATCH /books/{id}`",
      }),
    }),
  })
  .openapi("Error");

export const json = <T extends z.ZodType>(schema: T, description: string) => ({
  content: { "application/json": { schema } },
  description,
});

/** The errors any signed-in route can answer with. */
export const errors = {
  400: json(ErrorSchema, "Invalid request"),
  401: json(ErrorSchema, "Not signed in"),
  403: json(ErrorSchema, "Not allowed"),
  404: json(ErrorSchema, "Not found"),
  409: json(ErrorSchema, "Conflict"),
} as const;

/** A response of raw bytes, of one of the media types `types`. */
export const binary = (description: string, types: string[]) => ({
  description,
  content: Object.fromEntries(
    types.map((type) => [
      type,
      { schema: z.string().openapi({ type: "string", format: "binary" }) },
    ]),
  ),
});

/** For routes that take files: 413 `file_too_large`, and 507 `demo_full` in demo mode. */
export const fileErrors = {
  413: json(ErrorSchema, "The file is too large"),
  507: json(ErrorSchema, "The demo has no room for more files"),
} as const;

/** For routes that ask the catalogues: 502 `metadata_unavailable`. */
export const catalogueErrors = {
  502: json(ErrorSchema, "No metadata source could be reached"),
} as const;

/** The client's IANA time zone, for routes that date timestamps in its calendar. */
export const TimeZone = z
  .string()
  .refine(isTimeZone, "Unknown time zone")
  .openapi({
    description:
      "The client's IANA time zone, such as `Europe/Berlin`, to date timestamps in its calendar; UTC without it",
    example: "Europe/Berlin",
  });

/** The conventions every route follows, as the description of `openapi.json`. */
export const apiDescription = `## Errors

Every error is \`{ "error": { "code": …, "message": … } }\`. \`code\` is one of the values of the \`Error\` schema and is what a client acts on; \`message\` is English text for people and may change. Each rule a client may need to tell apart has a code of its own, which the routes' descriptions name. A request that does not match a route's schema gives 400 \`validation_failed\`, or the code of the rule it breaks where the route names one (such as \`invalid_isbn\`). Some errors carry more: \`bookId\` names the book a request ran into, \`size\` how much of a file the server holds, \`page\` the highest page logged when a page count would fall below it. A request body may have up to ${maxBodyBytes / 1024 / 1024} MB, 413 \`body_too_large\` beyond; the routes that take files name their own limits.

## Keys

Scripts and agents sign in with a personal API key, sent as \`Authorization: Bearer hoot_…\`, and act as its person. A read-only key may only send \`GET\` and \`HEAD\`; a read and write key may also add and change, but of all deleting only that of its person's own progress entries. No key may use \`/account\`, \`/reading/wishlist-link\` or what only admins can do, remove several books, replace a file or write a transcript. Such a request answers 403 \`key_not_allowed\`.

## Days

Timestamps are integer milliseconds. A day is \`YYYY-MM-DD\` in the calendar of the person making the change. The server keeps no "today" of its own, since it may run in another time zone than the household: a request that records a day sends it, and the statistics take the client's \`today\`. Where the server dates a timestamp itself (books added in the household activity, the CSV export), the client sends its IANA \`timeZone\`; without it the day is UTC's.

## Adding books

A client learns what the library has before it adds: the ISBN lookup, the catalogue search and an upload's contents give each result's \`matches\`, the books it may be with what the household has of each. It then sends the one request that does what the user chose: \`POST /books\` always creates a new book, and adding a copy, a file, a borrowed loan, a reading status or an ISBN to a known book goes through that book's own routes. A 409 there means that the library changed since the lookup.

## Sending a change again

Apps that work offline keep changes in a queue and send them once they reach the server, which can mean sending one twice. Six requests are made for this: setting the reading status, recording progress, deleting a progress entry, finishing a book, lending a copy and marking a loan returned. They follow the same rules:

- \`id\`: a request that creates a row (a read-through, a progress entry, a loan) may name it with a UUID the client made. When the user already has that row where the request would put it, the request changes nothing and answers with the current state. An id that anything else has is refused with 409 \`id_taken\`.
- \`ifCurrent\`: the user's current read-through of the book as the client saw it when the change was made (\`{ id, status }\`, or null for none). When the change is already applied the request changes nothing; otherwise, when that read-through is no longer current or its status differs, it is refused with 409 \`reading_changed\`. Progress names its read-through with \`readingId\` instead, because an entry may arrive after the read-through it belongs to was finished.
- Marking a loan returned again changes nothing.
- Deleting a progress entry again answers 404 \`not_found\` and changes nothing; a client takes that as done.`;
