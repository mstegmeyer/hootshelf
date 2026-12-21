import { describe, expect, test } from "vitest";
import {
  digitsOnly,
  isValidPageCount,
  isValidPublishedYear,
  latestPublishedYear,
} from "./book-numbers.ts";

const now = new Date(2026, 11, 31);

describe("digitsOnly", () => {
  test("keeps only the digits", () => {
    expect(digitsOnly("-5abc")).toBe("5");
    expect(digitsOnly("1,200")).toBe("1200");
    expect(digitsOnly("")).toBe("");
  });
});

describe("isValidPublishedYear", () => {
  test("allows empty, this year and next year", () => {
    expect(isValidPublishedYear("", now)).toBe(true);
    expect(isValidPublishedYear("1999", now)).toBe(true);
    expect(isValidPublishedYear("2027", now)).toBe(true);
  });

  test("rejects later years", () => {
    expect(isValidPublishedYear("2028", now)).toBe(false);
    expect(isValidPublishedYear("9999", now)).toBe(false);
  });

  test("takes next year from the given date", () => {
    expect(latestPublishedYear(new Date(2030, 0, 1))).toBe(2031);
  });
});

describe("isValidPageCount", () => {
  test("allows empty and 1 up to the limit", () => {
    expect(isValidPageCount("")).toBe(true);
    expect(isValidPageCount("1")).toBe(true);
    expect(isValidPageCount("100000")).toBe(true);
  });

  test("rejects 0 and too many", () => {
    expect(isValidPageCount("0")).toBe(false);
    expect(isValidPageCount("100001")).toBe(false);
  });
});
