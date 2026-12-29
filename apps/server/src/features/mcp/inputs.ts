import { normalizeIsbn } from "@hootshelf/core";
import { z } from "zod";
import { Refusal } from "./api.ts";

export const bookId = z.uuid().describe("The book's id, from search_library");

export const uploadId = z.uuid().describe("An upload's id, from start_upload");

/** The input of a tool that answers its `items` a page at a time. */
export const paging = (items: string) => ({
  cursor: z
    .string()
    .optional()
    .describe(
      "nextCursor of the previous answer, with the same other arguments, for the next page",
    ),
  limit: z
    .number()
    .int()
    .min(1)
    .max(50)
    .default(20)
    .describe(`How many ${items} a page holds`),
});

export function isbn13Of(isbn: string) {
  const isbn13 = normalizeIsbn(isbn);
  if (!isbn13) {
    throw new Refusal(
      "invalid_isbn",
      `Not a valid ISBN: ${JSON.stringify(isbn)}`,
    );
  }
  return isbn13;
}
