import { daysInYear, daysPassed, goalRate } from "@hootshelf/core";

export type GoalKind = "books" | "pages";

/** `most` is as far as holding the button makes sense; the web takes more. */
export const goalSteps = {
  books: { step: 1, most: 500 },
  pages: { step: 100, most: 200_000 },
} as const;

/** The goal one step up (1) or down (-1); the same one where it ends. */
export function steppedGoal(kind: GoalKind, value: number, by: 1 | -1) {
  const { step, most } = goalSteps[kind];
  return by > 0
    ? Math.max(value, Math.min(most, (Math.floor(value / step) + 1) * step))
    : Math.min(value, Math.max(step, (Math.ceil(value / step) - 1) * step));
}

export type GoalMeaning =
  | { says: "reached" }
  | {
      says: "perMonth" | "every" | "perDay" | "perWeek" | "perWeekNow";
      count: number;
    };

const longestMonth = 31;

/** What is still to be read for a goal; null for a year that is over. */
export function goalMeaning(
  kind: GoalKind,
  {
    target,
    current,
    year,
    today,
  }: { target: number; current: number; year: number; today: string },
): GoalMeaning | null {
  const left = target - current;
  if (left <= 0) return { says: "reached" };
  const thisYear = Number(today.slice(0, 4));
  if (year < thisYear) return null;
  // Today still counts.
  const days = daysInYear(year) - Math.max(0, daysPassed(year, today) - 1);
  const { everyDays, perWeek, perDay } = goalRate(left, days);
  if (kind === "pages") {
    if (days < 7) return { says: "perDay", count: perDay };
    return { says: year > thisYear ? "perWeek" : "perWeekNow", count: perWeek };
  }
  if (left > days) return { says: "perDay", count: perDay };
  return days > longestMonth && everyDays <= longestMonth
    ? { says: "perMonth", count: Math.round((left * 365) / (days * 12)) }
    : { says: "every", count: everyDays };
}
