import { describe, expect, it } from "vitest";
import {
  daysInYear,
  daysPassed,
  goalPace,
  goalProgress,
  goalRate,
  isLeapYear,
  isTooEarlyToBeBehind,
  plannedCount,
  steppedGoal,
  suggestedGoal,
} from "./goal.ts";

describe("daysInYear / isLeapYear", () => {
  it("recognises Gregorian leap years", () => {
    expect(isLeapYear(2024)).toBe(true);
    expect(daysInYear(2024)).toBe(366);
    expect(isLeapYear(2026)).toBe(false);
    expect(daysInYear(2026)).toBe(365);
    expect(isLeapYear(1900)).toBe(false);
    expect(isLeapYear(2000)).toBe(true);
  });
});

describe("daysPassed", () => {
  it("counts days of the year up to today inclusive", () => {
    expect(daysPassed(2026, "2026-01-01")).toBe(1);
    expect(daysPassed(2026, "2026-12-31")).toBe(365);
    expect(daysPassed(2024, "2024-12-31")).toBe(366);
    expect(daysPassed(2025, "2026-06-15")).toBe(365);
    expect(daysPassed(2024, "2026-06-15")).toBe(366);
    expect(daysPassed(2027, "2026-06-15")).toBe(0);
  });
});

describe("goalPace", () => {
  it("marks reached regardless of year", () => {
    expect(goalPace(24, 24, 2026, "2026-06-01")).toEqual({ status: "reached" });
    expect(goalPace(30, 24, 2025, "2026-06-01")).toEqual({ status: "reached" });
    expect(goalPace(24, 24, 2027, "2026-06-01")).toEqual({ status: "reached" });
  });

  it("reports ahead, behind and on_track for the current year", () => {
    // 2026-07-02 is day 183 of 365 -> expected = Math.round(24 * 183 / 365) = 12
    expect(goalPace(14, 24, 2026, "2026-07-02")).toEqual({
      status: "ahead",
      by: 2,
    });
    expect(goalPace(12, 24, 2026, "2026-07-02")).toEqual({
      status: "on_track",
    });
    expect(goalPace(10, 24, 2026, "2026-07-02")).toEqual({
      status: "behind",
      by: 2,
    });
  });

  it("handles start of year cleanly", () => {
    // 2026-01-01 is day 1 -> expected = Math.round(24 / 365) = 0
    expect(goalPace(0, 24, 2026, "2026-01-01")).toEqual({ status: "on_track" });
    expect(goalPace(1, 24, 2026, "2026-01-01")).toEqual({
      status: "ahead",
      by: 1,
    });
  });

  it("marks past unmet goals as missed and future unmet goals as upcoming", () => {
    expect(goalPace(20, 24, 2025, "2026-01-01")).toEqual({
      status: "missed",
      by: 4,
    });
    expect(goalPace(0, 24, 2027, "2026-12-20")).toEqual({
      status: "upcoming",
    });
  });
});

describe("goalProgress", () => {
  it("computes only the configured targets", () => {
    expect(
      goalProgress(
        { books: 24, pages: null },
        { books: 14, pages: 3200 },
        2026,
        "2026-07-02",
      ),
    ).toEqual({
      books: { target: 24, current: 14, pace: { status: "ahead", by: 2 } },
      pages: null,
    });

    expect(
      goalProgress(
        { books: null, pages: 10000 },
        { books: 5, pages: 5000 },
        2026,
        "2026-07-02",
      ),
    ).toEqual({
      books: null,
      pages: {
        target: 10000,
        current: 5000,
        pace: { status: "behind", by: 14 },
      },
    });
  });
});

describe("plannedCount", () => {
  it("gives the count the plan expects by today", () => {
    expect(
      plannedCount({ current: 2, pace: { status: "behind", by: 3 } }),
    ).toBe(5);
    expect(plannedCount({ current: 8, pace: { status: "ahead", by: 3 } })).toBe(
      5,
    );
    expect(plannedCount({ current: 5, pace: { status: "on_track" } })).toBe(5);
  });

  it("is null when no plan applies", () => {
    expect(
      plannedCount({ current: 9, pace: { status: "reached" } }),
    ).toBeNull();
    expect(
      plannedCount({ current: 1, pace: { status: "missed", by: 8 } }),
    ).toBeNull();
    expect(
      plannedCount({ current: 0, pace: { status: "upcoming" } }),
    ).toBeNull();
  });
});

describe("suggestedGoal", () => {
  it("asks for a tenth more than last year", () => {
    expect(suggestedGoal({ books: 20, pages: 6879 })).toEqual({
      books: 22,
      pages: 7500,
    });
  });

  it("asks for at least one book and 500 pages more", () => {
    expect(suggestedGoal({ books: 3, pages: 900 })).toEqual({
      books: 4,
      pages: 1500,
    });
  });

  it("starts with a book a month after a year without any", () => {
    const first = { books: 12, pages: 4000 };
    expect(suggestedGoal(null)).toEqual(first);
    expect(suggestedGoal({ books: 0, pages: 120 })).toEqual(first);
  });
});

describe("goalRate", () => {
  it("spreads what is left over the days", () => {
    expect(goalRate(22, 365).everyDays).toBe(17);
    expect(goalRate(7500, 365)).toEqual({
      everyDays: 1,
      perWeek: 144,
      perDay: 21,
    });
  });

  it("asks for no more in a week than is left", () => {
    expect(goalRate(121, 1)).toEqual({
      everyDays: 1,
      perWeek: 121,
      perDay: 121,
    });
  });

  it("counts the last day as a day", () => {
    expect(goalRate(9, 0).perDay).toBe(9);
  });
});

describe("steppedGoal", () => {
  const pages = { step: 500, most: 100_000 };

  it("leads to the next step up or down", () => {
    expect(steppedGoal(4000, 1, pages)).toBe(4500);
    expect(steppedGoal(4000, -1, pages)).toBe(3500);
    expect(steppedGoal(4250, 1, pages)).toBe(4500);
    expect(steppedGoal(4250, -1, pages)).toBe(4000);
  });

  it("never goes the wrong way from a number that was typed", () => {
    expect(steppedGoal(300, -1, pages)).toBe(300);
    expect(steppedGoal(300, 1, pages)).toBe(500);
    expect(steppedGoal(200_000, 1, pages)).toBe(200_000);
    expect(steppedGoal(200_000, -1, pages)).toBe(199_500);
  });

  it("starts at the first step without a number", () => {
    expect(steppedGoal(0, -1, pages)).toBe(500);
    expect(steppedGoal(0, 1, pages)).toBe(500);
  });
});

describe("isTooEarlyToBeBehind", () => {
  const behind = { status: "behind", by: 1 } as const;

  it("holds from 1 to 7 January of the goal's year", () => {
    expect(isTooEarlyToBeBehind(behind, 2027, "2027-01-01")).toBe(true);
    expect(isTooEarlyToBeBehind(behind, 2027, "2027-01-07")).toBe(true);
    expect(isTooEarlyToBeBehind(behind, 2027, "2027-01-08")).toBe(false);
  });

  it("is only about being behind in the running year", () => {
    expect(
      isTooEarlyToBeBehind({ status: "ahead", by: 1 }, 2027, "2027-01-02"),
    ).toBe(false);
    expect(isTooEarlyToBeBehind(behind, 2026, "2027-01-02")).toBe(false);
  });
});
