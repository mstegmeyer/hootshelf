import { fold } from "@hootshelf/core";
import {
  type QueryClient,
  queryOptions,
  useMutation,
  useQueryClient,
} from "@tanstack/react-query";
import { api, unwrap } from "../../lib/api";
import { invalidate, queryKeys } from "../../lib/query-keys";

const fetchSeries = async () => (await unwrap(api.series.$get())).items;

export type Series = Awaited<ReturnType<typeof fetchSeries>>[number];

/** An existing series by id, or a new series name to create when saving. */
export type SeriesChoice = { id: string } | { name: string };

export const seriesQuery = queryOptions({
  queryKey: queryKeys.series.all,
  queryFn: fetchSeries,
});

/**
 * Turns a `SeriesChoice` into a series id, matching an existing series with
 * the same folded name or creating one when needed.
 */
export async function resolveSeriesId(
  queryClient: QueryClient,
  choice: SeriesChoice | null | undefined,
): Promise<string | null> {
  if (!choice) return null;
  if ("id" in choice) return choice.id;
  const trimmed = choice.name.trim();
  if (!trimmed) return null;
  const existing = await queryClient.ensureQueryData(seriesQuery);
  const folded = fold(trimmed);
  const match = existing.find((s) => fold(s.name) === folded);
  if (match) return match.id;
  const created = await unwrap(api.series.$post({ json: { name: trimmed } }));
  await queryClient.invalidateQueries({ queryKey: queryKeys.series.all });
  return created.id;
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

export function useDeleteSeries(id: string, onDone: () => void) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => unwrap(api.series[":id"].$delete({ param: { id } })),
    onSuccess: () => {
      onDone();
      return invalidate(queryClient, "series");
    },
  });
}
