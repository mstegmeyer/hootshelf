import { describe, expect, test } from "vitest";
import { goalMeaning, steppedGoal } from "./goal-steps.ts";

describe("a step of a goal", () => {
  test("is one book or a hundred pages", () => {
    expect(steppedGoal("books", 18, 1)).toBe(19);
    expect(steppedGoal("books", 18, -1)).toBe(17);
    expect(steppedGoal("pages", 7000, 1)).toBe(7100);
    expect(steppedGoal("pages", 7000, -1)).toBe(6900);
  });

  test("leads from an odd number of pages to the next hundred", () => {
    expect(steppedGoal("pages", 8250, 1)).toBe(8300);
    expect(steppedGoal("pages", 8250, -1)).toBe(8200);
  });

  test("ends at the lowest and the highest goal", () => {
    expect(steppedGoal("books", 1, -1)).toBe(1);
    expect(steppedGoal("pages", 100, -1)).toBe(100);
    expect(steppedGoal("books", 500, 1)).toBe(500);
    expect(steppedGoal("pages", 200_000, 1)).toBe(200_000);
  });

  test("never goes the wrong way from a goal that was typed elsewhere", () => {
    expect(steppedGoal("books", 800, 1)).toBe(800);
    expect(steppedGoal("books", 800, -1)).toBe(799);
    expect(steppedGoal("pages", 40, -1)).toBe(40);
    expect(steppedGoal("pages", 40, 1)).toBe(100);
  });
});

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
