import { expect, it } from "vitest";
import { latestOf, outrankedBy, replacedBy, shareOf } from "./share.ts";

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

it("names the entry that stays the latest over a new one", () => {
  const totals = { pageCount: 400, duration: null };
  const logged = [
    { id: "a", date: "2026-11-01", page: 50, time: null },
    { id: "b", date: "2026-11-02", page: 24, time: null },
  ];
  const on = (date: string, page: number) => ({ date, page, time: null });
  // A lower page on the same day, or any page on an earlier one, stays behind.
  expect(outrankedBy(logged, on("2026-11-02", 22), totals)?.id).toBe("b");
  expect(outrankedBy(logged, on("2026-11-01", 300), totals)?.id).toBe("b");
  // Further on the same day, or a later day, is the new latest.
  expect(outrankedBy(logged, on("2026-11-02", 30), totals)).toBeUndefined();
  expect(outrankedBy(logged, on("2026-11-03", 1), totals)).toBeUndefined();
  // Logging the latest again changes nothing to warn about.
  expect(outrankedBy(logged, on("2026-11-02", 24), totals)).toBeUndefined();
  expect(outrankedBy([], on("2026-11-02", 24), totals)).toBeUndefined();
});

it("names the entries of the day that one logged by hand replaces", () => {
  const totals = { pageCount: 400, duration: 36_000_000 };
  const on = (date: string, page: number) => ({ date, page, time: null });
  const further = on("2026-11-02", 200);
  const heard = { date: "2026-11-02", page: null, time: 21_600_000 };
  const logged = [
    further,
    heard,
    on("2026-11-02", 50),
    on("2026-11-02", 100),
    on("2026-11-01", 300),
    on("2026-11-03", 300),
  ];
  expect(replacedBy(logged, on("2026-11-02", 100), totals)).toEqual([
    further,
    heard,
  ]);
  expect(replacedBy(logged, on("2026-11-02", 399), totals)).toEqual([]);
});
