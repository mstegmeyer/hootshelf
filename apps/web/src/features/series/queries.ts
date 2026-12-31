import { fold } from "@hootshelf/core";
import {
  type QueryClient,
  queryOptions,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { api, unwrap } from "../../lib/api";
import { type HeldKey, useHeld } from "../../lib/held";
import { invalidate, queryKeys } from "../../lib/query-keys";

const fetchSeries = async () => (await unwrap(api.series.$get())).items;

export type Series = Awaited<ReturnType<typeof fetchSeries>>[number];

/** An existing series by id, or a new series name to create when saving. */
export type SeriesChoice = { id: string } | { name: string };

export const seriesQuery = queryOptions({
  queryKey: queryKeys.series.all,
  queryFn: fetchSeries,
});

export const heldSeries = ({ id }: Pick<Series, "id">): HeldKey =>
  `series:${id}`;

/** Those to choose from: one whose deletion is held is as good as gone. */
export function useSeries() {
  const { data: allSeries = [] } = useQuery(seriesQuery);
  const { has } = useHeld();
  return allSeries.filter((series) => !has(heldSeries(series)));
}

/** The series fields for `POST /books` and `PATCH /books/{id}`. */
export type SeriesPayload =
  | {
      seriesId: string | null;
      seriesName?: undefined;
      seriesPosition: number | null;
    }
  | { seriesId?: undefined; seriesName: string; seriesPosition: number | null };

/**
 * Turns a `SeriesChoice` and position into the fields for `POST /books` and
 * `PATCH /books/{id}`. Matches an existing series by folded name so its id is
 * sent when known; otherwise sends `seriesName` so the server creates it in
 * the same transaction as the book.
 */
export function seriesPayload(
  existing: readonly Pick<Series, "id" | "name">[],
  choice: SeriesChoice | null | undefined,
  position: number | null,
): SeriesPayload {
  if (!choice) return { seriesId: null, seriesPosition: null };
  if ("id" in choice) return { seriesId: choice.id, seriesPosition: position };
  const trimmed = choice.name.trim();
  if (!trimmed) return { seriesId: null, seriesPosition: null };
  const folded = fold(trimmed);
  const match = existing.find((s) => fold(s.name) === folded);
  if (match) return { seriesId: match.id, seriesPosition: position };
  return { seriesName: trimmed, seriesPosition: position };
}

/**
 * Resolves a `SeriesChoice` against the cached or fetched series list, without
 * creating a series ahead of saving the book.
 */
export async function resolveSeriesPayload(
  queryClient: QueryClient,
  choice: SeriesChoice | null | undefined,
  position: number | null,
): Promise<SeriesPayload> {
  if (!choice || "id" in choice || !choice.name.trim()) {
    return seriesPayload([], choice, position);
  }
  const existing = await queryClient.ensureQueryData(seriesQuery);
  return seriesPayload(existing, choice, position);
}

/**
 * `onDone` runs before the refresh: the refreshed list may drop the series
 * and unmount the caller.
 */
export function useRenameSeries(id: string, onDone: () => void) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (name: string) =>
      unwrap(api.series[":id"].$patch({ param: { id }, json: { name } })),
    onSuccess: () => {
      onDone();
      return invalidate(queryClient, "series");
    },
  });
}
