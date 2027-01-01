import { type ReadFormat, todayIso } from "@hootshelf/core";
import { queryOptions } from "@tanstack/react-query";
import { api, unwrap } from "../../lib/api";
import { queryKeys } from "../../lib/query-keys";

export const membersQuery = queryOptions({
  queryKey: queryKeys.statistics.members(),
  queryFn: async () => (await unwrap(api.statistics.members.$get())).items,
});

/**
 * Statistics of one user, or of the household when `userId` is missing. The
 * per-day figures count the days of `year` up to the browser's `today`.
 */
export const fetchStatistics = (
  userId: string | undefined,
  year: number,
  today: string,
) =>
  unwrap(api.statistics.$get({ query: { userId, year: String(year), today } }));

export const statisticsQuery = (
  userId: string | undefined,
  year: number,
  today = todayIso(),
) =>
  queryOptions({
    queryKey: queryKeys.statistics.report(userId, year, today),
    queryFn: () => fetchStatistics(userId, year, today),
  });

/** A bar of a chart, whose books a dialog shows; a `month` is 1 to 12. */
export type Bar =
  | { kind: "finished"; year: number; month?: number }
  | { kind: "genre"; year: number; genreId: string; genre: string }
  | {
      kind: "format";
      year: number;
      format: ReadFormat | "none";
      name: string;
    }
  | { kind: "undated" }
  | { kind: "pages" | "time"; year: number; month: number };

export type BarBook = {
  /** Of a finished read, as are `endedOn` and `rating`. */
  readingId?: string;
  user: { id: string; name: string };
  book: {
    id: string;
    title: string;
    authors: string[];
    thumbnailUrl: string | null;
  };
  format: ReadFormat | null;
  endedOn?: string;
  rating?: number | null;
  /** Pages or milliseconds, behind a bar that counts these. */
  amount?: number;
};

export async function booksBehind(
  userId: string | undefined,
  bar: Bar,
): Promise<{ items: BarBook[] }> {
  switch (bar.kind) {
    case "finished":
      return unwrap(
        api.statistics.finished.$get({
          query: {
            userId,
            year: String(bar.year),
            month: bar.month === undefined ? undefined : String(bar.month),
          },
        }),
      );
    case "genre":
      return unwrap(
        api.statistics.finished.$get({
          query: { userId, year: String(bar.year), genreId: bar.genreId },
        }),
      );
    case "format":
      return unwrap(
        api.statistics.finished.$get({
          query: { userId, year: String(bar.year), format: bar.format },
        }),
      );
    case "undated":
      return unwrap(
        api.statistics.finished.undated.$get({ query: { userId } }),
      );
    case "pages":
    case "time":
      return unwrap(
        api.statistics.read.$get({
          query: {
            userId,
            year: String(bar.year),
            month: String(bar.month),
            unit: bar.kind,
          },
        }),
      );
  }
}

export const barBooksQuery = (userId: string | undefined, bar: Bar) =>
  queryOptions({
    queryKey: queryKeys.statistics.books(userId, bar),
    queryFn: async () => (await booksBehind(userId, bar)).items,
  });
