import { todayIso } from "@hootshelf/core";
import { queryOptions } from "@tanstack/react-query";
import { api, unwrap } from "../../lib/api";
import { queryKeys } from "../../lib/query-keys";
import { booksBehind, fetchStatistics } from "../statistics/queries";
import { yearFigures } from "./year";

const finishedIn = async (userId: string | undefined, year: number) =>
  (
    await unwrap(
      api.statistics.finished.$get({ query: { userId, year: String(year) } }),
    )
  ).items;

export type FinishedRead = Awaited<ReturnType<typeof finishedIn>>[number];

/**
 * All that the Journal shows of a year of one user, or of the household when
 * `userId` is missing. In one query, so that what it counts, draws and says is
 * always of the same year, person and moment.
 */
export const journalQuery = (
  userId: string | undefined,
  year: number,
  today = todayIso(),
) =>
  queryOptions({
    queryKey: queryKeys.statistics.journal(userId, year, today),
    queryFn: async () => {
      const [statistics, reads] = await Promise.all([
        fetchStatistics(userId, year, today),
        finishedIn(userId, year),
      ]);
      const { bestMonth } = yearFigures(reads, statistics);
      const [inBestMonth, undated] = await Promise.all([
        bestMonth !== null &&
          booksBehind(userId, { kind: "pages", year, month: bestMonth }),
        statistics.undated > 0 && booksBehind(userId, { kind: "undated" }),
      ]);
      return {
        userId,
        year,
        statistics,
        reads,
        /** What was read in the month with the most pages, the most first. */
        inBestMonth: inBestMonth ? inBestMonth.items : [],
        undated: undated ? undated.items : [],
      };
    },
  });

export type Journal = Awaited<
  ReturnType<NonNullable<ReturnType<typeof journalQuery>["queryFn"]>>
>;
