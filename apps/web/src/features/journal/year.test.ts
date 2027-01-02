import { describe, expect, it } from "vitest";
import {
  listenedAmount,
  readsByMonth,
  yearFigures,
  yearsToChoose,
} from "./year";

type Format = "print" | "ebook" | "audiobook" | null;

const read = (endedOn: string, format: Format = "print", name = endedOn) => ({
  name,
  readingId: name,
  endedOn,
  format,
});

const minutes = (count: number) => count * 60_000;

/** Twelve months with nothing but what is given, by month. */
const months = (amounts: Record<number, number> = {}) =>
  Array.from({ length: 12 }, (_, at) => amounts[at + 1] ?? 0);

describe("readsByMonth", () => {
  it("has twelve months, each with its reads from the first to the last", () => {
    const year = readsByMonth([
      read("2026-12-24"),
      read("2026-03-21"),
      read("2026-03-02"),
    ]);
    expect(year.map(({ month }) => month)).toEqual([
      1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12,
    ]);
    expect(year[2]?.reads.map(({ endedOn }) => endedOn)).toEqual([
      "2026-03-02",
      "2026-03-21",
    ]);
    expect(year[11]?.reads).toHaveLength(1);
    expect(year[0]?.reads).toEqual([]);
  });

  it("leaves the given reads in their order", () => {
    const reads = [read("2026-03-21"), read("2026-03-02")];
    readsByMonth(reads);
    expect(reads.map(({ endedOn }) => endedOn)).toEqual([
      "2026-03-21",
      "2026-03-02",
    ]);
  });
});

describe("yearFigures", () => {
  const statistics = {
    pagesRead: 720,
    listened: [
      { readingId: "a", time: minutes(60) },
      { readingId: "b", time: minutes(30) },
      { readingId: "unfinished", time: minutes(6) },
    ],
    pagesPerMonth: months({ 3: 200, 9: 520 }),
  };

  it("counts the reads by type, one without a type as unknown", () => {
    const { byKind } = yearFigures(
      [
        read("2026-01-01"),
        read("2026-01-02"),
        read("2026-02-01", "ebook"),
        read("2026-03-01", "audiobook"),
        read("2026-04-01", null),
      ],
      statistics,
    );
    expect(byKind).toEqual({ print: 2, ebook: 1, audiobook: 1, unknown: 1 });
  });

  it("takes the pages from the statistics", () => {
    expect(yearFigures([], statistics).pages).toBe(720);
  });

  it("takes the time of the finished audiobooks on the shelf alone", () => {
    const { time } = yearFigures(
      [
        read("2026-03-01", "audiobook", "a"),
        read("2026-03-02", "audiobook", "b"),
        read("2026-03-03", "print", "c"),
      ],
      statistics,
    );
    expect(time).toBe(minutes(90));
    const one = [read("2026-03-02", "audiobook", "b")];
    expect(yearFigures(one, statistics).time).toBe(minutes(30));
    const without = [read("2026-03-03", "audiobook", "d")];
    expect(yearFigures(without, statistics).time).toBe(0);
  });

  it("names the month with the most pages, the first of two equal ones", () => {
    expect(yearFigures([], statistics).bestMonth).toBe(9);
    const pagesPerMonth = months({ 3: 200, 9: 200 });
    expect(yearFigures([], { ...statistics, pagesPerMonth }).bestMonth).toBe(3);
  });

  it("names no month without pages", () => {
    const figures = yearFigures([read("2026-03-01", "audiobook")], {
      pagesRead: 0,
      listened: [],
      pagesPerMonth: months(),
    });
    expect(figures.bestMonth).toBeNull();
  });
});

describe("listenedAmount", () => {
  it("drops the seconds, as a length does elsewhere", () => {
    expect(listenedAmount(minutes(5.9))).toEqual({ unit: "minutes", value: 5 });
  });

  it("is in minutes under half an hour, then in half hours", () => {
    expect(listenedAmount(minutes(29))).toEqual({ unit: "minutes", value: 29 });
    expect(listenedAmount(minutes(30))).toEqual({ unit: "hours", value: 0.5 });
    expect(listenedAmount(minutes(100))).toEqual({ unit: "hours", value: 1.5 });
    expect(listenedAmount(minutes(2290))).toEqual({ unit: "hours", value: 38 });
  });

  it("is nothing under half a minute", () => {
    expect(listenedAmount(0)).toBeNull();
    expect(listenedAmount(20_000)).toBeNull();
  });
});

describe("yearsToChoose", () => {
  it("has the running year and the one on the page, whatever was read", () => {
    expect(yearsToChoose([2024], 2026, 2019)).toEqual({
      earlier: [],
      last: [2019, 2024, 2026],
    });
  });

  it("keeps five years side by side and puts the rest of more in a menu", () => {
    const five = [2022, 2023, 2024, 2025, 2026];
    expect(yearsToChoose(five, 2026, 2026)).toEqual({
      earlier: [],
      last: five,
    });
    expect(yearsToChoose([2020, 2021, ...five], 2026, 2020)).toEqual({
      earlier: [2022, 2021, 2020],
      last: [2023, 2024, 2025, 2026],
    });
  });
});
