import { describe, expect, it } from "vitest";
import { formatDayMonth } from "./format";

describe("formatDayMonth", () => {
  const march = new Date(2026, 2, 3);

  it("gives the day and the month name in English", () => {
    expect(formatDayMonth("en", march)).toBe("March 3");
  });

  it("gives the day and the month name in German", () => {
    expect(formatDayMonth("de", march)).toBe("3. März");
  });
});
