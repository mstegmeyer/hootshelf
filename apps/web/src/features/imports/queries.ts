import { queryOptions } from "@tanstack/react-query";
import { api, unwrap } from "../../lib/api";
import { queryKeys } from "../../lib/query-keys";
import type { Choice } from "./choices";

/** The e-books of the import folder, as the books they would become; read afresh each time. */
export const batchQuery = queryOptions({
  queryKey: queryKeys.uploads.batch(),
  queryFn: async () => (await unwrap(api.uploads["import-batch"].$get())).items,
  gcTime: 0,
  staleTime: 0,
});

export type BatchItem = Awaited<
  ReturnType<NonNullable<typeof batchQuery.queryFn>>
>[number];

/** Adds the chosen items; each result says what became of one. */
export const importItems = async (items: Choice[]) =>
  (await unwrap(api.uploads["import-batch"].$post({ json: { items } })))
    .results;
