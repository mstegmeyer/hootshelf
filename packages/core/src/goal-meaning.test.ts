import { describe, expect, test } from "vitest";
import { goalMeaning } from "./goal-meaning.ts";

describe("what a goal means", () => {
  const books = (target: number, current: number, today: string, year = 2027) =>
    goalMeaning("books", { target, current, year, today });
  const pages = (target: number, current: number, today: string, year = 2027) =>
    goalMeaning("pages", { target, current, year, today });

  test("is so many books a month while there are months left", () => {
    expect(books(12, 0, "2027-01-01")).toEqual({ says: "perMonth", count: 1 });
    expect(books(18, 0, "2027-01-01")).toEqual({ says: "perMonth", count: 2 });
    expect(books(24, 12, "2027-07-02")).toEqual({ says: "perMonth", count: 2 });
  });

  test("is one book every so many days where that is less than one a month", () => {
    expect(books(7, 0, "2027-01-01")).toEqual({ says: "every", count: 52 });
  });

  test("is counted in days in the last month", () => {
    expect(books(20, 17, "2027-12-11")).toEqual({ says: "every", count: 7 });
    expect(books(20, 17, "2027-12-29")).toEqual({ says: "every", count: 1 });
    expect(books(20, 10, "2027-12-28")).toEqual({ says: "perDay", count: 3 });
  });

  test("is so many pages a week from today, and a day in the last week", () => {
    expect(pages(7000, 0, "2027-01-01")).toEqual({
      says: "perWeekNow",
      count: 135,
    });
    expect(pages(7000, 6879, "2027-12-31")).toEqual({
      says: "perDay",
      count: 121,
    });
  });

  test("is the whole year for one that has not begun", () => {
    expect(books(24, 0, "2026-12-20")).toEqual({ says: "perMonth", count: 2 });
    expect(pages(7000, 0, "2026-12-20")).toEqual({
      says: "perWeek",
      count: 135,
    });
  });

  test("is that it is reached, in any year", () => {
    expect(books(18, 18, "2027-05-01")).toEqual({ says: "reached" });
    expect(pages(100, 250, "2027-05-01", 2025)).toEqual({ says: "reached" });
  });

  test("is nothing for a year that is over", () => {
    expect(books(24, 18, "2027-05-01", 2026)).toBeNull();
  });
});
