import { daysInYear, daysPassed, goalRate } from "./goal.ts";

export type GoalMeaning =
  | { says: "reached" }
  | {
      says: "perMonth" | "every" | "perDay" | "perWeek" | "perWeekNow";
      count: number;
    };

const longestMonth = 31;

/**
 * What is still to be read for a goal, as the goal's sentence says it; null for
 * a year that is over.
 */
export function goalMeaning(
  kind: "books" | "pages",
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
