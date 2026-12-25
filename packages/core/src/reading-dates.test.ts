import { describe, expect, it } from "vitest";
import { dateSteps, endsBeforeStart } from "./reading-dates.ts";

describe("endsBeforeStart", () => {
  it("is true only when both days are known and out of order", () => {
    expect(endsBeforeStart("2026-12-05", "2026-12-04")).toBe(true);
    expect(endsBeforeStart("2026-12-05", "2026-12-05")).toBe(false);
    expect(endsBeforeStart(null, "2026-12-04")).toBe(false);
    expect(endsBeforeStart("2026-12-05", null)).toBe(false);
  });
});

describe("dateSteps", () => {
  const saved = { startedOn: "2026-12-01", endedOn: "2026-12-05" };

  it("has only the dates that changed", () => {
    expect(dateSteps(saved, saved)).toEqual([]);
    expect(dateSteps(saved, { ...saved, startedOn: null })).toEqual(["start"]);
    expect(dateSteps(saved, { ...saved, endedOn: "2026-12-07" })).toEqual([
      "finish",
    ]);
  });

  it("starts with the start date when both move back", () => {
    const next = { startedOn: "2026-11-01", endedOn: "2026-11-05" };
    expect(dateSteps(saved, next)).toEqual(["start", "finish"]);
  });

  it("starts with the finish date when the start moves past the saved one", () => {
    const next = { startedOn: "2026-12-10", endedOn: "2026-12-15" };
    expect(dateSteps(saved, next)).toEqual(["finish", "start"]);
    expect(dateSteps(saved, { ...next, endedOn: null })).toEqual([
      "finish",
      "start",
    ]);
  });
});
