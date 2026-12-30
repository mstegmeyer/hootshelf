import { infiniteQueryOptions } from "@tanstack/react-query";
import { api, unwrap } from "../../lib/api";
import { queryKeys } from "../../lib/query-keys";
import type { Fills } from "./audiobook-lookups";
import type { Choice } from "./choices";

const fetchBatchPage = (cursor?: string) =>
  unwrap(api.uploads["import-batch"].$get({ query: { cursor, limit: "20" } }));

export type BatchItem = Awaited<
  ReturnType<typeof fetchBatchPage>
>["items"][number];

/** The e-books of the import folder, as the books they would become; read afresh each time. */
export const batchQuery = infiniteQueryOptions({
  queryKey: queryKeys.uploads.batch(),
  queryFn: ({ pageParam }) => fetchBatchPage(pageParam),
  initialPageParam: undefined as string | undefined,
  getNextPageParam: (page) => page.nextCursor ?? undefined,
  gcTime: 0,
  staleTime: 0,
});

/** Looks an item up in the catalogues: by its ISBNs, else by title and author. */
export const lookUpItem = (key: string) =>
  unwrap(api.uploads["import-batch"].lookup.$get({ query: { key } }));

/** Adds the chosen items; each result says what became of one. */
export const importItems = async (items: Choice[]) =>
  (await unwrap(api.uploads["import-batch"].$post({ json: { items } })))
    .results;

const fetchAudiobookPage = (cursor?: string) =>
  unwrap(
    api.uploads["import-audiobooks"].$get({ query: { cursor, limit: "20" } }),
  );

export type AudiobookItem = Awaited<
  ReturnType<typeof fetchAudiobookPage>
>["items"][number];

/** The audiobooks of the import folder, as the books they would become. */
export const audiobookBatchQuery = infiniteQueryOptions({
  queryKey: queryKeys.uploads.audiobookBatch(),
  queryFn: ({ pageParam }) => fetchAudiobookPage(pageParam),
  initialPageParam: undefined as string | undefined,
  getNextPageParam: (page) => page.nextCursor ?? undefined,
  gcTime: 0,
  staleTime: 0,
});

/** Looks an audiobook up in the catalogues: by its ISBN, else by title and author. */
export const lookUpAudiobook = (key: string) =>
  unwrap(api.uploads["import-audiobooks"].lookup.$get({ query: { key } }));

/** Adds the chosen audiobooks; each result says what became of one. */
export const importAudiobooks = async (
  items: (Choice<Fills> & { files: number; size: number })[],
) =>
  (await unwrap(api.uploads["import-audiobooks"].$post({ json: { items } })))
    .results;
