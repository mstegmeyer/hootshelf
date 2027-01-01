import { describe, expect, it } from "vitest";
import { listeningChart } from "./listening.ts";

const minute = 60_000;
const hour = 60 * minute;

function months(month: number, ms: number) {
  return Array.from({ length: 12 }, (_, m) => (m === month ? ms : 0));
}

describe("listeningChart", () => {
  it("shows nothing without listening", () => {
    expect(listeningChart(Array(12).fill(0))).toBeNull();
  });

  it("shows nothing when no month has a full minute", () => {
    expect(listeningChart(months(3, 8_000))).toBeNull();
    expect(listeningChart([59_000, 59_000, ...Array(10).fill(0)])).toBeNull();
  });

  it("counts minutes while the biggest month is under two hours", () => {
    expect(listeningChart(months(3, 30 * minute))).toEqual({
      unit: "minutes",
      values: months(3, 30),
    });
    expect(listeningChart(months(0, 20 * minute - 1))).toEqual({
      unit: "minutes",
      values: months(0, 19),
    });
    expect(listeningChart(months(0, 2 * hour - minute))).toEqual({
      unit: "minutes",
      values: months(0, 119),
    });
  });

  it("counts hours in tenths from two hours on", () => {
    expect(listeningChart(months(0, 2 * hour))).toEqual({
      unit: "hours",
      values: months(0, 2),
    });
    expect(
      listeningChart([5 * hour, 20 * minute, ...Array(10).fill(0)]),
    ).toEqual({
      unit: "hours",
      values: [5, 0.3, ...Array(10).fill(0)],
    });
  });
});
