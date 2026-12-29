import { describe, expect, it } from "vitest";
import {
  besideColumn,
  besideMargin,
  coverColumns,
  listPaneWidth,
  pageMargin,
  readerColumns,
  twoPaneMinWidth,
} from "./layout.ts";

describe("besideMargin", () => {
  it("adds nothing where the system leaves the side free", () => {
    expect(besideMargin(0, 16)).toBe(0);
  });

  it("adds nothing for a strip that the margin already covers", () => {
    expect(besideMargin(12, 16)).toBe(0);
  });

  it("ends contents where the side bar's space begins", () => {
    expect(besideMargin(84, 16) + 16).toBe(84);
  });

  // The window's widths and side bar as the simulator reports them.
  it("keeps the iPhone Duo's layouts beside its bar", () => {
    const beside = (width: number) => width - besideMargin(84, pageMargin);
    expect(coverColumns(beside(466), pageMargin, 12)).toBe(3);
    expect(beside(466)).toBeLessThan(twoPaneMinWidth);
    expect(beside(951)).toBeGreaterThan(twoPaneMinWidth);
  });
});

describe("besideColumn", () => {
  it("counts the whole side where the column fills the window", () => {
    expect(besideColumn(84, 466)).toBe(84);
  });

  it("counts only what reaches the column in a wider window", () => {
    expect(besideColumn(84, 740)).toBe(34);
    expect(besideColumn(84, 951)).toBe(0);
  });
});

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
