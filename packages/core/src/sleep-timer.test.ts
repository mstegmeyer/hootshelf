import { describe, expect, it } from "vitest";
import {
  addSleep,
  type SleepTimer,
  sleepAfterMove,
  sleepDue,
  sleepFor,
  sleepMinutesLeft,
  sleepPresets,
  typedSleepMinutes,
} from "./sleep-timer.ts";

const line = {
  duration: 5000,
  chapters: [{ start: 0 }, { start: 2000 }],
};

describe("sleepFor", () => {
  it("is no timer for off", () => {
    expect(sleepFor("off", 0, line, 0)).toBeNull();
  });
  it("counts minutes from now", () => {
    expect(sleepFor(15, 1000, line, 0)).toEqual({
      kind: "time",
      until: 901_000,
    });
    expect(sleepFor(60, 0, line, 0)).toEqual({
      kind: "time",
      until: 3_600_000,
    });
  });
  it("ends at the end of the chapter the time is in", () => {
    expect(sleepFor("chapter", 0, line, 500)).toEqual({
      kind: "chapter",
      end: 2000,
    });
    expect(sleepFor("chapter", 0, line, 2500)).toEqual({
      kind: "chapter",
      end: 5000,
    });
  });
  it("takes a book without chapters as one chapter", () => {
    expect(sleepFor("chapter", 0, { duration: 900, chapters: [] }, 10)).toEqual(
      {
        kind: "chapter",
        end: 900,
      },
    );
  });
});

describe("sleepAfterMove", () => {
  it("moves a chapter timer to the chapter jumped into", () => {
    expect(sleepAfterMove({ kind: "chapter", end: 2000 }, line, 2500)).toEqual({
      kind: "chapter",
      end: 5000,
    });
  });
  it("leaves other timers alone", () => {
    const timer: SleepTimer = { kind: "time", until: 10 };
    expect(sleepAfterMove(timer, line, 2500)).toBe(timer);
    expect(sleepAfterMove(null, line, 2500)).toBeNull();
  });
});

describe("sleepDue", () => {
  it("is due when a time timer's moment has come", () => {
    const timer: SleepTimer = { kind: "time", until: 1000 };
    expect(sleepDue(timer, 999, 0)).toBe(false);
    expect(sleepDue(timer, 1000, 0)).toBe(true);
  });
  it("is due when a chapter timer's end is reached", () => {
    const timer: SleepTimer = { kind: "chapter", end: 2000 };
    expect(sleepDue(timer, 99_999, 1999)).toBe(false);
    expect(sleepDue(timer, 0, 2000)).toBe(true);
  });
  it("is never due without a timer", () => {
    expect(sleepDue(null, 99_999, 99_999)).toBe(false);
  });
});

describe("typedSleepMinutes", () => {
  it("takes the digits of what was typed", () => {
    expect(typedSleepMinutes("25")).toBe(25);
    expect(typedSleepMinutes(" 7 min")).toBe(7);
  });

  it("has none for an empty field or zero", () => {
    expect(typedSleepMinutes("")).toBeNull();
    expect(typedSleepMinutes("0")).toBeNull();
  });

  it("stays within two hours", () => {
    expect(typedSleepMinutes("999")).toBe(120);
  });
});

describe("sleepMinutesLeft", () => {
  it("counts a minute that has begun as whole", () => {
    expect(sleepMinutesLeft(90_000, 0)).toBe(2);
    expect(sleepMinutesLeft(60_000, 0)).toBe(1);
    expect(sleepMinutesLeft(60_000, 90_000)).toBe(0);
  });
});

describe("sleepPresets", () => {
  it("are what both apps offer", () => {
    expect(sleepPresets).toEqual([15, 30, 45]);
  });
});

describe("addSleep", () => {
  it("adds to a timer by the clock", () => {
    expect(addSleep({ kind: "time", until: 60_000 }, 5, 0)).toEqual({
      kind: "time",
      until: 360_000,
    });
  });
  it("counts from now where the timer has already run out", () => {
    expect(addSleep({ kind: "time", until: 60_000 }, 5, 90_000)).toEqual({
      kind: "time",
      until: 390_000,
    });
  });
  it("adds nothing to a timer by the chapter or to none", () => {
    const timer: SleepTimer = { kind: "chapter", end: 2000 };
    expect(addSleep(timer, 5, 0)).toBe(timer);
    expect(addSleep(null, 5, 0)).toBeNull();
  });
});
