import { normalizeIsbn } from "./isbn.ts";

export type BookQuery =
  { kind: "isbn"; isbn13: string } | { kind: "title"; text: string };

/**
 * What the Add book search field holds: a valid ISBN is looked up, anything
 * else is searched for by title or author. Null when there is nothing to ask.
 */
export function parseBookQuery(input: string): BookQuery | null {
  const text = input.trim();
  if (!text) return null;
  const isbn13 = normalizeIsbn(text);
  return isbn13 ? { kind: "isbn", isbn13 } : { kind: "title", text };
}
