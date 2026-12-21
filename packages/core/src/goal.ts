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
