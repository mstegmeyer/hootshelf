import type { GoalPace, GoalTarget } from "@hootshelf/core";
import type { TFunction } from "i18next";

/** Formats just the count portion, e.g. "12 of 24 books". */
export function formatGoalProgress(
  kind: "books" | "pages",
  item: Pick<GoalTarget, "current" | "target">,
  t: TFunction<"statistics">,
  formatNumber: (n: number) => string,
): string {
  return t(kind === "books" ? "goal.booksProgress" : "goal.pagesProgress", {
    count: item.target,
    current: formatNumber(item.current),
    target: formatNumber(item.target),
  });
}

/** Formats just the pace portion, e.g. "2 ahead of plan", or null for upcoming years. */
export function formatGoalPace(
  pace: GoalPace,
  t: TFunction<"statistics">,
  formatNumber: (n: number) => string,
): string | null {
  switch (pace.status) {
    case "upcoming":
      return null;
    case "reached":
      return t("goal.pace.reached");
    case "ahead":
      return t("goal.pace.ahead", { by: formatNumber(pace.by) });
    case "behind":
      return t("goal.pace.behind", { by: formatNumber(pace.by) });
    case "on_track":
      return t("goal.pace.onTrack");
    case "missed":
      return t("goal.pace.missed", { by: formatNumber(pace.by) });
  }
}

/** Formats one goal target (books or pages) with its pace, e.g. "12 of 24 books — 2 ahead of plan". */
export function formatGoalTarget(
  kind: "books" | "pages",
  item: GoalTarget,
  t: TFunction<"statistics">,
  formatNumber: (n: number) => string,
): string {
  const progress = formatGoalProgress(kind, item, t, formatNumber);
  const paceText = formatGoalPace(item.pace, t, formatNumber);
  return paceText ? t("goal.withPace", { progress, pace: paceText }) : progress;
}

/** Unclamped completion percentage for display (e.g. 125 for 30 of 24). */
export function goalActualPercent(
  item: Pick<GoalTarget, "current" | "target">,
): number {
  if (item.target <= 0) return 0;
  return Math.max(0, Math.round((item.current / item.target) * 100));
}

/** Clamps goal completion to 0–100 for a progress bar. */
export function goalPercent(
  item: Pick<GoalTarget, "current" | "target">,
): number {
  return Math.min(100, goalActualPercent(item));
}
