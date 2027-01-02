import { parseBookQuery } from "./book-query.ts";

/**
 * What to ask the catalogues for `q`, and after how long without typing; null
 * while it is too short. A whole ISBN is not typed further, so it goes at once.
 */
export function catalogueAsk(q: string, typingRestMs = 600) {
  const query = parseBookQuery(q);
  if (query?.kind === "isbn") {
    return { kind: query.kind, value: query.isbn13, restMs: 0 };
  }
  if (!query || query.text.length < 3) return null;
  return { kind: query.kind, value: query.text, restMs: typingRestMs };
}
