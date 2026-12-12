import { expect, test } from "vitest";
import { dayEntry, raisesProgress } from "./auto-progress.ts";

const logged = [
  { id: "a", date: "2026-11-02", page: 100 },
  { id: "b", date: "2026-11-20", page: 90 },
  { id: "c", date: "2026-11-20", page: 120 },
];

test("raises only above every page logged for the read-through", () => {
  expect([
    raisesProgress(logged, "2026-11-20", 121),
    raisesProgress(logged, "2026-11-20", 120),
    raisesProgress(logged, "2026-11-21", 110),
    raisesProgress([], "2026-11-20", 1),
  ]).toEqual([true, false, false, true]);
});

test("never writes a day before one already logged", () => {
  expect([
    raisesProgress(logged, "2026-11-19", 500),
    raisesProgress(logged, "2026-11-21", 500),
  ]).toEqual([false, true]);
});

test("raises the day's highest entry", () => {
  expect(dayEntry(logged, "2026-11-20")).toEqual(logged[2]);
  expect(dayEntry(logged, "2026-11-21")).toBe(null);
});
