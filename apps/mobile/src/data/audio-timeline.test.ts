import { describe, expect, it } from "vitest";
import {
  chapterAt,
  opensAt,
  type SleepTimer,
  sleepDue,
  type Timeline,
  timeOf,
  trackAt,
} from "./audio-timeline.ts";

const line: Timeline = {
  duration: 5000,
  tracks: [
    { position: 0, duration: 2000 },
    { position: 1, duration: 3000 },
  ],
  chapters: [
    { title: "One", start: 0 },
    { title: "Two", start: 2000 },
  ],
};

describe("trackAt", () => {
  it("finds the track and the offset in it", () => {
    expect(trackAt(line, 2500)).toEqual({ index: 1, offset: 500 });
  });

  it("starts the next track at its boundary", () => {
    expect(trackAt(line, 2000)).toEqual({ index: 1, offset: 0 });
  });

  it("puts the end of the book at the end of the last track", () => {
    expect(trackAt(line, 99_999)).toEqual({ index: 1, offset: 3000 });
  });

  it("clamps negative times to the start", () => {
    expect(trackAt(line, -5)).toEqual({ index: 0, offset: 0 });
  });
});

describe("timeOf", () => {
  it("adds the offset to the tracks before", () => {
    expect(timeOf(line, 1, 500)).toBe(2500);
  });
});

describe("chapterAt", () => {
  it("ends a chapter where the next starts", () => {
    expect(chapterAt(line, 1999)).toEqual({
      index: 0,
      title: "One",
      start: 0,
      end: 2000,
    });
  });

  it("ends the last chapter with the book", () => {
    expect(chapterAt(line, 4999)).toEqual({
      index: 1,
      title: "Two",
      start: 2000,
      end: 5000,
    });
  });

  it("makes one chapter of a book without chapters", () => {
    expect(chapterAt({ ...line, chapters: [] }, 3000)).toEqual({
      index: 0,
      title: "",
      start: 0,
      end: 5000,
    });
  });
});

describe("opensAt", () => {
  const long: Timeline = {
    duration: 60_000,
    tracks: [{ position: 0, duration: 60_000 }],
    chapters: [],
  };

  it("prefers the stored place", () => {
    expect(opensAt(long, 2500, 100)).toBe(2500);
  });

  it("falls back to the latest entry", () => {
    expect(opensAt(long, null, 100)).toBe(100);
  });

  it("starts at 0 without either", () => {
    expect(opensAt(long, null, null)).toBe(0);
  });

  it("starts over within 3 seconds of the end", () => {
    expect(opensAt(long, 58_000, null)).toBe(0);
    expect(opensAt(long, 57_000, null)).toBe(57_000);
  });

  it("starts over beyond the end", () => {
    expect(opensAt(long, 90_000, null)).toBe(0);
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
