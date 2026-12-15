import { clock } from "@hootshelf/core";

/** Where a reading stands: a page or a time in the audio, and the book's totals. */
export type Reached = {
  page: number | null;
  time: number | null;
  pageCount: number | null;
  duration: number | null;
};

/** The reading keys this text uses, with the values each one takes. */
export type ReachedKey = "page" | "pageOf" | "timeOf";
export type ReachedTranslate = (
  key: ReachedKey,
  values: { page?: number; time?: string; total?: number | string },
) => string;

/**
 * The place a reading has reached, such as "Page 3 of 10" or "1:00:00",
 * with the total when the book has one. `null` when nothing is recorded.
 * A progress entry holds a page or a time, never both; a time wins.
 */
export function reachedText(reached: Reached, t: ReachedTranslate) {
  if (reached.time !== null) {
    return reached.duration
      ? t("timeOf", {
          time: clock(reached.time),
          total: clock(reached.duration),
        })
      : clock(reached.time);
  }
  if (reached.page !== null) {
    return reached.pageCount
      ? t("pageOf", { page: reached.page, total: reached.pageCount })
      : t("page", { page: reached.page });
  }
  return null;
}
