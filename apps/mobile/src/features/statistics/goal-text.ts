import { type GoalPace, type GoalTarget, plannedCount } from "@hootshelf/core";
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

/** Formats just the pace portion, e.g. "2 books ahead of plan", or null for upcoming years. */
export function formatGoalPace(
  kind: "books" | "pages",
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
      return t("goal.pace.ahead", {
        context: kind,
        count: pace.by,
        by: formatNumber(pace.by),
      });
    case "behind":
      return t("goal.pace.behind", {
        context: kind,
        count: pace.by,
        by: formatNumber(pace.by),
      });
    case "on_track":
      return t("goal.pace.onTrack");
    case "missed":
      return t("goal.pace.missed", {
        context: kind,
        count: pace.by,
        by: formatNumber(pace.by),
      });
  }
}

/**
 * Explains the plan marker behind the pace, e.g. "Plan for today: 14 books",
 * with a note on the amber bar when behind. Null when no plan applies.
 */
export function formatGoalPlan(
  kind: "books" | "pages",
  item: GoalTarget,
  t: TFunction<"statistics">,
  formatNumber: (n: number) => string,
): string | null {
  const planned = plannedCount(item);
  if (planned === null) return null;
  const text = t("goal.plan", {
    context: kind,
    count: planned,
    planned: formatNumber(planned),
  });
  return item.pace.status === "behind"
    ? t("goal.planWithNote", { plan: text, note: t("goal.planBehind") })
    : text;
}

/** Formats one goal target (books or pages) with its pace, e.g. "12 of 24 books — 2 books ahead of plan". */
export function formatGoalTarget(
  kind: "books" | "pages",
  item: GoalTarget,
  t: TFunction<"statistics">,
  formatNumber: (n: number) => string,
): string {
  const progress = formatGoalProgress(kind, item, t, formatNumber);
  const paceText = formatGoalPace(kind, item.pace, t, formatNumber);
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
