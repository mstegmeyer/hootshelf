import { describe, expect, test } from "vitest";
import { goalMeaning } from "./goal-meaning.ts";

const books = (target: number, current: number, today: string, year = 2027) =>
  goalMeaning("books", { target, current, year, today });
const pages = (target: number, current: number, today: string, year = 2027) =>
  goalMeaning("pages", { target, current, year, today });

describe("goalMeaning", () => {
  test("on 1 January the whole year lies ahead", () => {
    expect(books(22, 0, "2027-01-01")).toEqual({ says: "perMonth", count: 2 });
    expect(books(9, 0, "2027-01-01")).toEqual({ says: "every", count: 41 });
    expect(pages(7500, 0, "2027-01-01")).toEqual({
      says: "perWeekNow",
      count: 144,
    });
  });

  test("counts what is left and the days left", () => {
    expect(books(22, 20, "2027-12-01")).toEqual({ says: "every", count: 16 });
    expect(pages(7500, 7379, "2027-12-31")).toEqual({
      says: "perDay",
      count: 121,
    });
  });

  test("a year to come has no today, a past one no rate", () => {
    expect(pages(7500, 0, "2026-12-31")).toEqual({
      says: "perWeek",
      count: 144,
    });
    expect(books(22, 20, "2028-01-01")).toBeNull();
    expect(books(22, 22, "2028-01-01")).toEqual({ says: "reached" });
  });
});
