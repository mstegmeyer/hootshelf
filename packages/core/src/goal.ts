const yearOf = (date: string) => Number(date.slice(0, 4));
const monthOf = (date: string) => Number(date.slice(5, 7)) - 1;

/** Whether `year` is a Gregorian leap year. */
export function isLeapYear(year: number): boolean {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

/** Number of days in `year` (365 or 366). */
export function daysInYear(year: number): number {
  return isLeapYear(year) ? 366 : 365;
}

/** Days of `year` that have passed by `today` (`YYYY-MM-DD`), `today` included. */
export function daysPassed(year: number, today: string): number {
  const days = (date: string) => {
    const d = new Date(0);
    d.setUTCFullYear(yearOf(date), monthOf(date), Number(date.slice(8, 10)));
    return d.getTime() / 86_400_000;
  };
  if (year > yearOf(today)) return 0;
  const padded = String(year).padStart(4, "0");
  const end = year < yearOf(today) ? `${padded}-12-31` : today;
  return days(end) - days(`${padded}-01-01`) + 1;
}

export type GoalPace =
  | { status: "reached" }
  | { status: "ahead"; by: number }
  | { status: "behind"; by: number }
  | { status: "on_track" }
  | { status: "missed"; by: number }
  | { status: "upcoming" };

export type GoalTarget = {
  target: number;
  current: number;
  pace: GoalPace;
};

/**
 * How `current` compares to `target` for `year` on the client's `today`
 * (`YYYY-MM-DD`). Reaching the target always wins; otherwise past years are
 * missed, future years are upcoming, and the current year compares against the
 * linear pace through the year.
 */
export function goalPace(
  current: number,
  target: number,
  year: number,
  today: string,
): GoalPace {
  if (current >= target) return { status: "reached" };
  const todayYear = yearOf(today);
  if (year < todayYear) return { status: "missed", by: target - current };
  if (year > todayYear) return { status: "upcoming" };
  const expected = Math.round(
    (target * daysPassed(year, today)) / daysInYear(year),
  );
  const diff = current - expected;
  if (diff > 0) return { status: "ahead", by: diff };
  if (diff < 0) return { status: "behind", by: -diff };
  return { status: "on_track" };
}

/** A few days into January the plan is ahead of anybody: that is not "behind". */
export const isTooEarlyToBeBehind = (
  pace: GoalPace,
  year: number,
  today: string,
) =>
  pace.status === "behind" &&
  year === yearOf(today) &&
  today.slice(5) <= "01-07";

/**
 * What the plan expects by today, in the target's own unit (books or pages):
 * the count on the linear pace through the year. Null when no plan applies
 * (goal reached, past year, upcoming year).
 */
export function plannedCount(
  target: Pick<GoalTarget, "current" | "pace">,
): number | null {
  const { current, pace } = target;
  switch (pace.status) {
    case "ahead":
      return current - pace.by;
    case "behind":
      return current + pace.by;
    case "on_track":
      return current;
    default:
      return null;
  }
}

/** Progress and pace for one target (books or pages). */
export function goalTarget(
  current: number,
  target: number,
  year: number,
  today: string,
): GoalTarget {
  return { target, current, pace: goalPace(current, target, year, today) };
}

/** Progress and pace for a yearly goal's books and/or pages targets. */
export function goalProgress(
  goal: { books: number | null; pages: number | null },
  actual: { books: number; pages: number },
  year: number,
  today: string,
): { books: GoalTarget | null; pages: GoalTarget | null } {
  return {
    books:
      goal.books !== null
        ? goalTarget(actual.books, goal.books, year, today)
        : null,
    pages:
      goal.pages !== null
        ? goalTarget(actual.pages, goal.pages, year, today)
        : null,
  };
}

const PAGE_STEP = 500;

/** A goal to start from: a tenth more than last year, or a book a month for somebody without books in that year. */
export function suggestedGoal(last: { books: number; pages: number } | null): {
  books: number;
  pages: number;
} {
  if (!last?.books) return { books: 12, pages: 4000 };
  const more = (count: number) => (count * 11) / 10;
  const steps = (pages: number) => pages / PAGE_STEP;
  return {
    books: Math.max(Math.round(more(last.books)), last.books + 1),
    pages:
      PAGE_STEP *
      Math.max(
        Math.round(steps(more(last.pages))),
        Math.ceil(steps(last.pages)) + 1,
      ),
  };
}

/** What it takes to get through the `left` books or pages of a goal in `days`: one every so many days, or so many a week or a day. */
export function goalRate(
  left: number,
  days: number,
): { everyDays: number; perWeek: number; perDay: number } {
  const time = Math.max(1, days);
  return {
    everyDays: Math.max(1, Math.round(time / left)),
    perWeek: Math.max(1, Math.min(left, Math.ceil((left * 7) / time))),
    perDay: Math.max(1, Math.ceil(left / time)),
  };
}

/**
 * `value` one step up (1) or down (-1): to the next multiple of `step`, no
 * further than `most` and never the wrong way from a number that was typed.
 */
export function steppedGoal(
  value: number,
  by: 1 | -1,
  { step, most }: { step: number; most: number },
): number {
  if (!value) return step;
  return by > 0
    ? Math.max(value, Math.min(most, (Math.floor(value / step) + 1) * step))
    : Math.min(value, Math.max(step, (Math.ceil(value / step) - 1) * step));
}
