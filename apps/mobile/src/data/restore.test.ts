import { describe, expect, it } from "vitest";
import { type Opening, openingReport, reopensAtPlace } from "./restore.ts";

describe("reopensAtPlace", () => {
  it("reopens at the place when the saved locator is not of this file", () => {
    expect(reopensAtPlace(3, false)).toBe(true);
    // In the file the book opens with, too.
    expect(reopensAtPlace(0, false)).toBe(true);
  });

  it("does not reopen when the saved locator belongs to the book", () => {
    expect(reopensAtPlace("locator", false)).toBe(false);
  });

  it("reopens at most once", () => {
    expect(reopensAtPlace(3, true)).toBe(false);
  });
});

describe("openingReport", () => {
  const at = (progression: number, href = "one.xhtml") => ({
    href,
    locations: { progression },
  });

  /** Which of the reports replace the start that was shown. */
  const replacing = (openedAt: number, ...reports: ReturnType<typeof at>[]) => {
    let opening: Opening | null = { at: at(openedAt), startShown: false };
    return reports.map((report) => {
      const answer = openingReport(opening, report);
      opening = answer.opening;
      return answer.replacesStart;
    });
  };

  it("counts a turn after a place on the file's first screen", () => {
    expect(replacing(0.05, at(0), at(0.14))).toEqual([false, false]);
  });

  it("takes the arrival in place of the start, then turns", () => {
    expect(replacing(0.5, at(0), at(0.43), at(0.57))).toEqual([
      false,
      true,
      false,
    ]);
    // Within a pixel of the next screen.
    expect(replacing(0.42857, at(0), at(0.428571428))).toEqual([false, true]);
  });

  it("takes an arrival that no start came before", () => {
    expect(replacing(0.5, at(0.43), at(0.36))).toEqual([false, false]);
  });

  it("ends at another file", () => {
    const next = at(0, "two.xhtml");
    expect(replacing(0.5, at(0), next, at(0.43))).toEqual([
      false,
      false,
      false,
    ]);
  });

  it("has nothing to replace when the book was opened at a file's start", () => {
    expect(replacing(0, at(0), at(0))).toEqual([false, false]);
    expect(openingReport(null, at(0)).replacesStart).toBe(false);
  });
});
