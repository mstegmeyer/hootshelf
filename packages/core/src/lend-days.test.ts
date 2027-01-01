import { describe, expect, test } from "vitest";
import { lendDays } from "./lend-days.ts";

describe("lendDays", () => {
  test("offers no day, two weeks and four weeks", () => {
    expect(lendDays("2027-01-31")).toEqual([null, "2027-02-14", "2027-02-28"]);
  });

  test("counts days over the change to summer time", () => {
    expect(lendDays("2027-03-20")).toEqual([null, "2027-04-03", "2027-04-17"]);
  });
});
