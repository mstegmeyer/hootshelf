import { lineQuery } from "@hootshelf/core";
import { keepPreviousData, queryOptions } from "@tanstack/react-query";
import type { InferResponseType } from "hono/client";
import type { LibraryQuery } from "../../data/library.ts";
import { type Api, callServer } from "../server/call.ts";

/** Where lines are looked for: one audiobook, or the books the Library's filters leave. */
export type LineScope = { fileId: string } | Omit<LibraryQuery, "q" | "sort">;

export type LineHit = InferResponseType<
  Api["transcripts"]["search"]["$get"],
  200
>["items"][number];

export const linesQuery = (q: string, limit: number, scope: LineScope) => {
  const query = { ...scope, q: q.trim(), limit: String(limit) };
  return queryOptions({
    queryKey: ["transcripts", "search", query],
    queryFn: () => callServer((api) => api.transcripts.search.$get({ query })),
    enabled: lineQuery(q) !== null,
    placeholderData: keepPreviousData,
    // Searches wait in line, so one that ran out of time would hold up others again.
    retry: false,
  });
};

/** Whether an audiobook has a transcript. */
export const transcriptQuery = (fileId: string) =>
  queryOptions({
    queryKey: ["transcripts", "of", fileId],
    queryFn: () =>
      callServer((api) =>
        api.files[":fileId"].transcript.$get({ param: { fileId } }),
      ),
  });
