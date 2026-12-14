import { todayIso } from "@hootshelf/core";
import { queryOptions } from "@tanstack/react-query";
import { api, unwrap } from "../../lib/api";
import { queryKeys } from "../../lib/query-keys";

export const membersQuery = queryOptions({
  queryKey: queryKeys.statistics.members(),
  queryFn: async () => (await unwrap(api.statistics.members.$get())).items,
});

/**
 * Statistics of one user, or of the household when `userId` is missing. The
 * per-day figures count the days of `year` up to the browser's today.
 */
export const statisticsQuery = (
  userId: string | undefined,
  year: number,
  today = todayIso(),
) =>
  queryOptions({
    queryKey: queryKeys.statistics.report(userId, year, today),
    queryFn: () =>
      unwrap(
        api.statistics.$get({
          query: { userId, year: String(year), today },
        }),
      ),
  });

/** The finished reads behind one month (1 to 12) of the books chart. */
export const finishedQuery = (
  userId: string | undefined,
  year: number,
  month: number,
) =>
  queryOptions({
    queryKey: queryKeys.statistics.finished(userId, year, month),
    queryFn: async () =>
      (
        await unwrap(
          api.statistics.finished.$get({
            query: { userId, year: String(year), month: String(month) },
          }),
        )
      ).items,
  });
