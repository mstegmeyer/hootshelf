import { describe, expect, it } from "vitest";
import { reopensAtPlace } from "./restore.ts";

describe("reopensAtPlace", () => {
  it("reopens on Android when the saved file is not in the book", () => {
    expect(reopensAtPlace("android", 3, false)).toBe(true);
    expect(reopensAtPlace("android", 0, false)).toBe(true);
  });

  it("does not reopen when the saved locator belongs to the book", () => {
    expect(reopensAtPlace("android", "locator", false)).toBe(false);
  });

  it("reopens at most once", () => {
    expect(reopensAtPlace("android", 3, true)).toBe(false);
  });

  it("leaves iOS to its go-to", () => {
    expect(reopensAtPlace("ios", 3, false)).toBe(false);
  });
});
