import { describe, expect, it, vi } from "vitest";
import {
  isNewerPlace,
  placeBody,
  positionStateOf,
  seekTimeToMs,
  syncPositionState,
} from "./tracking";

describe("placeBody", () => {
  it("describes the place as a time and a share of the book", () => {
    expect(placeBody(2500, 5000, 7)).toEqual({
      locator: "2500",
      fraction: 0.5,
      reachedAt: 7,
    });
  });

  it("names the place in whole milliseconds", () => {
    expect(placeBody(2500.7, 5000, 7).locator).toBe("2501");
  });

  it("never goes above the whole book", () => {
    expect(placeBody(9000, 5000, 7).fraction).toBe(1);
  });

  it("has no share of a book without length", () => {
    expect(placeBody(0, 0, 7).fraction).toBe(0);
  });
});

describe("isNewerPlace", () => {
  const own = { time: 500, reachedAt: 2000, sent: true, revision: 7 };

  it("goes by the revision, not by the devices' clocks", () => {
    expect(isNewerPlace({ revision: 8, reachedAt: 1000 }, own)).toBe(true);
    expect(isNewerPlace({ revision: 7, reachedAt: 9000 }, own)).toBe(false);
  });

  it("takes the later one when the own place never reached the server", () => {
    const unsent = { ...own, sent: false };
    expect(isNewerPlace({ revision: 8, reachedAt: 1000 }, unsent)).toBe(false);
    expect(isNewerPlace({ revision: 8, reachedAt: 3000 }, unsent)).toBe(true);
  });
});

describe("Media Session helpers", () => {
  it("converts seekto seconds to milliseconds", () => {
    expect(seekTimeToMs({ seekTime: 42.5 })).toBe(42_500);
    expect(seekTimeToMs({ seekTime: undefined })).toBe(0);
    expect(seekTimeToMs({ seekTime: -5 })).toBe(0);
    expect(seekTimeToMs({ seekTime: Number.NaN })).toBe(0);
  });

  it("computes clamped position state in seconds and rejects invalid inputs", () => {
    expect(positionStateOf(120_000, 30_500, 1.5)).toEqual({
      duration: 120,
      position: 30.5,
      playbackRate: 1.5,
    });
    expect(positionStateOf(60_000, 90_000, 1)).toEqual({
      duration: 60,
      position: 60,
      playbackRate: 1,
    });
    expect(positionStateOf(0, 0, 1)).toBeNull();
    expect(positionStateOf(Number.NaN, 1000, 1)).toBeNull();
    expect(positionStateOf(60_000, 1000, 0)).toBeNull();
  });

  it("calls setPositionState safely and ignores missing or throwing implementations", () => {
    const setPositionState = vi.fn();
    syncPositionState({ setPositionState }, 100_000, 25_000, 1.25);
    expect(setPositionState).toHaveBeenCalledWith({
      duration: 100,
      position: 25,
      playbackRate: 1.25,
    });

    // Does not throw when mediaSession or setPositionState is absent.
    expect(() =>
      syncPositionState(undefined, 100_000, 25_000, 1),
    ).not.toThrow();
    expect(() =>
      syncPositionState(
        {} as Pick<MediaSession, "setPositionState">,
        100_000,
        25_000,
        1,
      ),
    ).not.toThrow();

    // Swallows errors thrown by setPositionState.
    const failing = vi.fn(() => {
      throw new TypeError("bad state");
    });
    expect(() =>
      syncPositionState({ setPositionState: failing }, 100_000, 25_000, 1),
    ).not.toThrow();
  });
});
