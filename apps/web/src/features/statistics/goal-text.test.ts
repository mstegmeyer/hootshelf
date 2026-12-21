import { resources } from "@hootshelf/locales/web";
import i18next from "i18next";
import { describe, expect, it } from "vitest";
import { formatGoalPlan, formatGoalTarget, goalPercent } from "./goal-text";

async function makeT(lng = "en") {
  const instance = i18next.createInstance();
  await instance.init({
    lng,
    defaultNS: "statistics",
    resources,
  });
  return instance.getFixedT(lng, "statistics");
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
    ).toBe("12 of 24 books — 2 books ahead of plan");

    expect(
      formatGoalTarget(
        "pages",
        { target: 8000, current: 3200, pace: { status: "behind", by: 400 } },
        t,
        fmt,
      ),
    ).toBe("3,200 of 8,000 pages — 400 pages behind plan");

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

describe("pace units and plurals", () => {
  const fmt = (n: number) => String(n);
  const pace = (
    kind: "books" | "pages",
    status: "ahead" | "behind" | "missed",
    by: number,
  ) =>
    formatGoalTarget(
      kind,
      { target: 100, current: 10, pace: { status, by } },
      fakeT,
      fmt,
    );
  let fakeT: Awaited<ReturnType<typeof makeT>>;

  it("names the unit and pluralises in English", async () => {
    fakeT = await makeT("en");
    expect(pace("books", "behind", 3)).toContain("3 books behind plan");
    expect(pace("books", "behind", 1)).toContain("1 book behind plan");
    expect(pace("pages", "ahead", 1)).toContain("1 page ahead of plan");
    expect(pace("pages", "ahead", 12)).toContain("12 pages ahead of plan");
    expect(pace("books", "missed", 2)).toContain("2 books short of goal");
    expect(pace("pages", "missed", 1)).toContain("1 page short of goal");
  });

  it("names the unit and pluralises in German", async () => {
    fakeT = await makeT("de");
    expect(pace("books", "behind", 3)).toContain("3 Bücher hinter dem Plan");
    expect(pace("books", "behind", 1)).toContain("1 Buch hinter dem Plan");
    expect(pace("pages", "ahead", 1)).toContain("1 Seite vor dem Plan");
    expect(pace("pages", "ahead", 12)).toContain("12 Seiten vor dem Plan");
    expect(pace("books", "missed", 2)).toContain("2 Bücher unter dem Ziel");
    expect(pace("pages", "missed", 1)).toContain("1 Seite unter dem Ziel");
  });
});

describe("formatGoalPlan", () => {
  const fmt = (n: number) => String(n);

  it("says what the plan expects today, and explains amber when behind", async () => {
    const en = await makeT("en");
    expect(
      formatGoalPlan(
        "books",
        { target: 24, current: 2, pace: { status: "behind", by: 3 } },
        en,
        fmt,
      ),
    ).toBe("Plan for today: 5 books. Amber means behind plan.");
    expect(
      formatGoalPlan(
        "pages",
        { target: 8000, current: 101, pace: { status: "ahead", by: 100 } },
        en,
        fmt,
      ),
    ).toBe("Plan for today: 1 page");
    expect(
      formatGoalPlan(
        "books",
        { target: 24, current: 3, pace: { status: "on_track" } },
        en,
        fmt,
      ),
    ).toBe("Plan for today: 3 books");
    expect(
      formatGoalPlan(
        "books",
        { target: 24, current: 24, pace: { status: "reached" } },
        en,
        fmt,
      ),
    ).toBeNull();
    const de = await makeT("de");
    expect(
      formatGoalPlan(
        "books",
        { target: 24, current: 2, pace: { status: "behind", by: 3 } },
        de,
        fmt,
      ),
    ).toBe("Plan für heute: 5 Bücher. Bernstein bedeutet hinter dem Plan.");
  });
});

describe("goalPercent", () => {
  it("clamps between 0 and 100", () => {
    expect(goalPercent({ current: 12, target: 24 })).toBe(50);
    expect(goalPercent({ current: 30, target: 24 })).toBe(100);
    expect(goalPercent({ current: 0, target: 24 })).toBe(0);
  });
});
