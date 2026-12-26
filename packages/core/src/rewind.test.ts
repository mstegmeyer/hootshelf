import { describe, expect, it } from "vitest";
import { placeAfterPause } from "./rewind.ts";

const resumed = (pause: number, place = 100_000, floor = 0) =>
  placeAfterPause({ reachedAt: 1000, now: 1000 + pause, place, floor });

const second = 1000;
const minute = 60 * second;
const day = 24 * 60 * minute;

describe("placeAfterPause", () => {
  it("goes back further the longer the pause", () => {
    expect(
      [
        0,
        10 * second - 1,
        10 * second,
        10 * minute - 1,
        10 * minute,
        day - 1,
        day,
        30 * day,
      ].map((pause) => resumed(pause)),
    ).toEqual([
      100_000, 100_000, 95_000, 95_000, 85_000, 85_000, 70_000, 70_000,
    ]);
  });

  it("stops at the chapter's start", () => {
    expect(resumed(day, 70_000, 60_000)).toBe(60_000);
    expect(resumed(day, 60_000, 60_000)).toBe(60_000);
  });

  it("stops at the start of the book", () => {
    expect(resumed(day, 12_000)).toBe(0);
  });

  it("never goes forward", () => {
    expect(resumed(day, 50_000, 60_000)).toBe(50_000);
    expect(resumed(-day)).toBe(100_000);
  });
});
