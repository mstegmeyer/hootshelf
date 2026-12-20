import { resources } from "@hootshelf/locales/web";
import i18next from "i18next";
import { describe, expect, it } from "vitest";
import { formatGoalTarget, goalPercent } from "./goal-text";

async function makeT() {
  const instance = i18next.createInstance();
  await instance.init({
    lng: "en",
    defaultNS: "statistics",
    resources,
  });
  return instance.getFixedT("en", "statistics");
}

describe("formatGoalTarget", () => {
  it("formats books and pages progress with pace", async () => {
    const t = await makeT();
    const fmt = (n: number) => n.toLocaleString("en-US");

    expect(
      formatGoalTarget(
        "books",
        { target: 24, current: 12, pace: { status: "ahead", by: 2 } },
        t,
        fmt,
      ),
    ).toBe("12 of 24 books — 2 ahead of plan");

    expect(
      formatGoalTarget(
        "pages",
        { target: 8000, current: 3200, pace: { status: "behind", by: 400 } },
        t,
        fmt,
      ),
    ).toBe("3,200 of 8,000 pages — 400 behind plan");

    expect(
      formatGoalTarget(
        "books",
        { target: 24, current: 24, pace: { status: "reached" } },
        t,
        fmt,
      ),
    ).toBe("24 of 24 books — goal reached");

    expect(
      formatGoalTarget(
        "books",
        { target: 24, current: 0, pace: { status: "upcoming" } },
        t,
        fmt,
      ),
    ).toBe("0 of 24 books");
  });
});

describe("goalPercent", () => {
  it("clamps between 0 and 100", () => {
    expect(goalPercent({ current: 12, target: 24 })).toBe(50);
    expect(goalPercent({ current: 30, target: 24 })).toBe(100);
    expect(goalPercent({ current: 0, target: 24 })).toBe(0);
  });
});
