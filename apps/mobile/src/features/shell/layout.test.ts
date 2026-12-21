import { describe, expect, it } from "vitest";
import { coverColumns, listPaneWidth, readerColumns } from "./layout.ts";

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

  it("gives phones two columns at large text", () => {
    for (const width of [360, 390, 430, 440]) {
      expect(coverColumns(width, 16, 12, 1.3)).toBe(2);
      expect(coverColumns(width, 16, 12, 3.1)).toBe(2);
    }
    expect(coverColumns(390, 16, 12, 1.2)).toBe(3);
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

describe("readerColumns", () => {
  it("shows two pages from 660 points on iOS", () => {
    expect(readerColumns(659, "ios")).toBe(1);
    expect(readerColumns(660, "ios")).toBe(2);
  });

  it("shows two pages from 960 points on Android, where Readium's stylesheet makes them", () => {
    expect(readerColumns(800, "android")).toBe(1);
    expect(readerColumns(959, "android")).toBe(1);
    expect(readerColumns(960, "android")).toBe(2);
  });
});
