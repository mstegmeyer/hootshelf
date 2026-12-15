// The series list from the local copy, equal to GET /series. The rules mirror
// apps/server/src/features/series/service.ts.

import { asc, count, eq } from "drizzle-orm";
import type { InferResponseType } from "hono/client";
import type { createApi } from "./api.ts";
import { book, type LocalDb, series } from "./schema.ts";

type Api = ReturnType<typeof createApi>;
export type SeriesItem = InferResponseType<
  Api["series"]["$get"],
  200
>["items"][number];

/** Every series with the number of books in it, ordered by folded name. */
export function listSeries(db: LocalDb): SeriesItem[] {
  return db
    .select({
      id: series.id,
      name: series.name,
      bookCount: count(book.id),
      createdAt: series.createdAt,
    })
    .from(series)
    .leftJoin(book, eq(book.seriesId, series.id))
    .groupBy(series.id)
    .orderBy(asc(series.foldedName), asc(series.id))
    .all();
}
