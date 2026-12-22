import { dayIn } from "@hootshelf/core";
import { describe, expect, it } from "vitest";
import { backupsToKeep } from "./keep.ts";

const defaults = { daily: 3, weekly: 4, monthly: 6 };
const kept = (days: string[], keep = defaults) =>
  [...backupsToKeep(days, keep)].sort();
/** 2025-12-23 to 2026-12-22, every day. */
const year = Array.from({ length: 365 }, (_, n) =>
  dayIn(Date.parse("2025-12-23") + n * 24 * 60 * 60 * 1000),
);
const keptOfYear = [
  "2026-07-31",
  "2026-08-31",
  "2026-09-30",
  "2026-10-31",
  "2026-11-30",
  "2026-12-06",
  "2026-12-13",
  "2026-12-20",
  "2026-12-21",
  "2026-12-22",
];

describe("backupsToKeep", () => {
  it("keeps the newest, and the newest of each week and month", () => {
    expect(kept(year)).toEqual(keptOfYear);
  });

  it("comes to the same when it runs after every backup", () => {
    let days: string[] = [];
    for (const day of year) days = kept([...days, day]);
    expect(days).toEqual(keptOfYear);
  });

  it("skips weeks and months without a backup", () => {
    expect(
      kept(["2026-03-02", "2026-03-03", "2026-03-04", "2026-12-22"], {
        daily: 1,
        weekly: 4,
        monthly: 6,
      }),
    ).toEqual(["2026-03-04", "2026-12-22"]);
  });

  it("keeps a week together over the new year", () => {
    expect(
      kept(["2026-12-31", "2027-01-01", "2027-01-03", "2027-01-04"], {
        daily: 1,
        weekly: 2,
        monthly: 0,
      }),
    ).toEqual(["2027-01-03", "2027-01-04"]);
  });

  it("follows other numbers", () => {
    expect(kept(year, { daily: 1, weekly: 0, monthly: 0 })).toEqual([
      "2026-12-22",
    ]);
    expect(kept(year, { daily: 1, weekly: 0, monthly: 3 })).toEqual([
      "2026-10-31",
      "2026-11-30",
      "2026-12-22",
    ]);
  });
});
