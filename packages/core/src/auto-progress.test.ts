import { describe, expect, test } from "vitest";
import {
  dayEntry,
  goesBackWithPlayer,
  type LoggedEntry,
  raisesProgress,
} from "./auto-progress.ts";

const pageEntry = (id: string, date: string, page: number): LoggedEntry => ({
  id,
  date,
  page,
  time: null,
});
const logged = [
  pageEntry("a", "2026-11-02", 100),
  pageEntry("b", "2026-11-20", 90),
  pageEntry("c", "2026-11-20", 120),
];
const pages = { pageCount: 600, duration: null };
const page = (date: string, value: number) => ({
  date,
  page: value,
  time: null,
});

test("raises only above every page logged for the read-through", () => {
  expect([
    raisesProgress(logged, page("2026-11-20", 121), pages),
    raisesProgress(logged, page("2026-11-20", 120), pages),
    raisesProgress(logged, page("2026-11-21", 110), pages),
    raisesProgress([], page("2026-11-20", 1), pages),
  ]).toEqual([true, false, false, true]);
});

test("never writes a day before one already logged", () => {
  expect([
    raisesProgress(logged, page("2026-11-19", 500), pages),
    raisesProgress(logged, page("2026-11-21", 500), pages),
  ]).toEqual([false, true]);
});

test("raises the day's highest entry", () => {
  expect(dayEntry(logged, "2026-11-20")).toEqual(logged[2]);
  expect(dayEntry(logged, "2026-11-21")).toBe(null);
});

test("raises the one with the greatest id of the day's equal entries", () => {
  const equal = [
    pageEntry("b", "2026-11-22", 50),
    pageEntry("a", "2026-11-22", 50),
  ];
  expect(dayEntry(equal, "2026-11-22")).toEqual(equal[0]);
  expect(dayEntry(equal.toReversed(), "2026-11-22")).toEqual(equal[0]);
});

test("a time entry is never the day's entry to raise", () => {
  expect(
    dayEntry(
      [...logged, { id: "z", date: "2026-11-21", page: null, time: 5 }],
      "2026-11-21",
    ),
  ).toBe(null);
});

test("raises the day's highest time entry, and never a page", () => {
  const entries = [
    { id: "a", date: "2026-11-22", page: null, time: 100 },
    { id: "b", date: "2026-11-22", page: null, time: 300 },
    { id: "c", date: "2026-11-22", page: 50, time: null },
    { id: "d", date: "2026-11-23", page: null, time: 900 },
  ];
  expect(dayEntry(entries, "2026-11-22", "time")).toEqual(entries[1]);
  expect(dayEntry(entries, "2026-11-22")).toEqual(entries[2]);
  expect(dayEntry(entries, "2026-11-24", "time")).toBe(null);
});

describe("an automatic entry rises only above everything reached", () => {
  const both = { pageCount: 400, duration: 36_000_000 };
  const first = { date: "2026-11-01", page: 300, time: null };
  const time = (date: string, value: number) => ({
    date,
    page: null,
    time: value,
  });

  test.each([
    [
      "12 % of the audio is below page 300 of 400",
      [first],
      time("2026-11-02", 4_320_000),
      false,
    ],
    [
      "80 % of the audio is above page 300 of 400",
      [first],
      time("2026-11-02", 28_800_000),
      true,
    ],
    [
      "a time above the same unit's value",
      [first, time("2026-11-02", 28_800_000)],
      time("2026-11-02", 30_000_000),
      true,
    ],
    [
      "a time equal to the same unit's value",
      [time("2026-11-02", 28_800_000)],
      time("2026-11-02", 28_800_000),
      false,
    ],
    [
      "page 310 (77.5 %) is below the audio's 80 %",
      [time("2026-11-02", 28_800_000)],
      page("2026-11-02", 310),
      false,
    ],
    [
      "page 340 (85 %) is above the audio's 80 %",
      [time("2026-11-02", 28_800_000)],
      page("2026-11-02", 340),
      true,
    ],
    [
      "page 320 is exactly the audio's 80 %",
      [time("2026-11-02", 28_800_000)],
      page("2026-11-02", 320),
      false,
    ],
    [
      "75 % of the audio is exactly page 300 of 400",
      [first],
      time("2026-11-02", 27_000_000),
      false,
    ],
    [
      "an entry dated later blocks it",
      [time("2026-11-03", 1)],
      time("2026-11-02", 30_000_000),
      false,
    ],
  ] as const)("%s", (_, entries, entry, expected) => {
    expect(raisesProgress(entries, entry, both)).toBe(expected);
  });

  test("an entry without a share compares with nothing in the other unit", () => {
    expect(
      raisesProgress([first], time("2026-11-02", 1), {
        pageCount: 400,
        duration: null,
      }),
    ).toBe(true);
  });
});

test("goes back with a player that stood where the progress is", () => {
  expect(goesBackWithPlayer(130_000, 130_000, 115_000)).toBe(true);
  expect(goesBackWithPlayer(130_000, 129_500, 115_000)).toBe(true);
  expect(goesBackWithPlayer(130_000, 180_000, 115_000)).toBe(true);
  expect(goesBackWithPlayer(130_000, 180_000, 150_000)).toBe(false);
  expect(goesBackWithPlayer(130_000, 60_000, 45_000)).toBe(false);
});
