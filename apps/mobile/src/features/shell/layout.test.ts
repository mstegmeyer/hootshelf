import { describe, expect, it } from "vitest";
import { coverColumns, listPaneWidth } from "./layout.ts";

describe("coverColumns", () => {
  it("gives phones three columns", () => {
    for (const width of [360, 390, 430, 440]) {
      expect(coverColumns(width, 16, 12)).toBe(3);
    }
  });

  it("gives wider space more columns", () => {
    expect(coverColumns(820, 16, 12)).toBeGreaterThan(3);
    expect(coverColumns(1180, 16, 12)).toBeGreaterThan(
      coverColumns(820, 16, 12),
    );
  });

  it("never gives fewer than three", () => {
    expect(coverColumns(200, 16, 12)).toBe(3);
  });
});

describe("listPaneWidth", () => {
  it("takes two fifths of the window", () => {
    expect(listPaneWidth(900)).toBe(360);
  });

  it("is clamped to 320 and 440", () => {
    expect(listPaneWidth(500)).toBe(320);
    expect(listPaneWidth(1366)).toBe(440);
  });
});
