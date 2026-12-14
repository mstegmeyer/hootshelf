import { expect, it } from "vitest";
import { latestOf, shareOf } from "./share.ts";

it("measures an entry against the total of its own unit", () => {
  expect(
    shareOf({ page: 120, time: null }, { pageCount: 400, duration: null }),
  ).toBe(0.3);
  expect(
    shareOf(
      { page: null, time: 21_600_000 },
      { pageCount: 400, duration: 36_000_000 },
    ),
  ).toBe(0.6);
  expect(
    shareOf({ page: 500, time: null }, { pageCount: 400, duration: null }),
  ).toBe(1);
  expect(
    shareOf({ page: null, time: 5 }, { pageCount: 400, duration: null }),
  ).toBeNull();
  expect(
    shareOf({ page: 10, time: null }, { pageCount: null, duration: 100 }),
  ).toBeNull();
});

it("picks the latest entry by date, then share, then value", () => {
  const totals = { pageCount: 400, duration: 36_000_000 };
  const early = { date: "2026-11-01", page: 350, time: null };
  const page = { date: "2026-11-02", page: 120, time: null };
  const audio = { date: "2026-11-02", page: null, time: 21_600_000 };
  expect(latestOf([], totals)).toBeUndefined();
  expect(latestOf([early, page, audio], totals)).toEqual(audio);
  expect(
    latestOf(
      [
        { date: "2026-11-02", page: null, time: 100 },
        { date: "2026-11-02", page: 10, time: null },
      ],
      { pageCount: 400, duration: null },
    ),
  ).toEqual({ date: "2026-11-02", page: 10, time: null });
});
