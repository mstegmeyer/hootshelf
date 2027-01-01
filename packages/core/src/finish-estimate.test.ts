import { describe, expect, it } from "vitest";
import { finishEstimate } from "./finish-estimate.ts";

const reading = {
  startedOn: "2026-12-01",
  today: "2026-12-10",
  reached: 100,
  total: 300,
};

describe("finishEstimate", () => {
  it("goes on at the pace from the first day to today, both counted", () => {
    expect(finishEstimate(reading)).toEqual({
      perDay: 10,
      finishOn: "2026-12-30",
    });
    expect(
      finishEstimate({ ...reading, startedOn: "2026-12-10", reached: 50 }),
    ).toEqual({ perDay: 50, finishOn: "2026-12-15" });
  });

  it("goes on into the next year", () => {
    expect(finishEstimate({ ...reading, total: 400 })?.finishOn).toBe(
      "2027-01-09",
    );
  });

  it.each([
    ["no start day", { startedOn: null }],
    ["a start day ahead", { startedOn: "2026-12-11" }],
    ["no total", { total: null }],
    ["nothing reached", { reached: 0 }],
    ["the end reached", { reached: 300 }],
    [
      "more than a year to go",
      { startedOn: "2026-02-14", reached: 2, total: 900 },
    ],
  ])("says nothing with %s", (_, change) => {
    expect(finishEstimate({ ...reading, ...change })).toBeNull();
  });

  it("names no pace that rounds to nothing", () => {
    const slow = {
      ...reading,
      startedOn: "2026-11-01",
      reached: 10,
      total: 20,
    };
    expect(finishEstimate(slow)?.perDay).toBeNull();
    expect(
      finishEstimate({
        ...reading,
        reached: 200_000,
        total: 400_000,
        unit: 60_000,
      }),
    ).toEqual({ perDay: null, finishOn: "2026-12-20" });
  });

  it("rounds the pace to its unit", () => {
    expect(
      finishEstimate({
        ...reading,
        reached: 900_000,
        total: 1_800_000,
        unit: 60_000,
      })?.perDay,
    ).toBe(120_000);
  });
});
