import { lineQuery } from "./line-search.ts";

export type SearchStatus =
  "typeMore" | "searching" | "nothing" | "tooMany" | "found";

/**
 * What the line search says about `words`. A `stale` answer is the one to the
 * words before, of which nothing may be claimed.
 */
export function searchStatus(
  words: string,
  answer: { count: number; stale: boolean } | undefined,
  limit: number,
): SearchStatus | null {
  if (!lineQuery(words)) return "typeMore";
  if (!answer || (answer.stale && answer.count === 0)) return "searching";
  if (answer.stale) return null;
  if (answer.count === 0) return "nothing";
  return answer.count === limit ? "tooMany" : "found";
}
