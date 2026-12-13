import { queryOptions } from "@tanstack/react-query";
import { api, unwrap } from "../../lib/api";
import { todayIso } from "../reading/queries";

export const membersQuery = queryOptions({
  queryKey: ["statistics", "members"],
  queryFn: () => unwrap(api.statistics.members.$get()),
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
    queryKey: ["statistics", userId ?? "household", year, today],
    queryFn: () =>
      unwrap(
        api.statistics.$get({
          query: { userId, year: String(year), today },
        }),
      ),
  });
