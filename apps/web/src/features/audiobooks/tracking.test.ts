import { describe, expect, it } from "vitest";
import {
  entryKey,
  lookingKey,
  lookingState,
  placeBody,
  stillLooking,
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

describe("keys", () => {
  it("name one entry per book and day", () => {
    expect(entryKey("b1", "2026-12-13")).toBe("player.entry.b1.2026-12-13");
  });

  it("name the answer per book", () => {
    expect(lookingKey("b1")).toBe("player.looking.b1");
  });
});

describe("stillLooking", () => {
  const current = { id: "r1", status: "read" };

  it("holds for the same read-through in the same state", () => {
    expect(stillLooking(lookingState(current), current)).toBe(true);
  });

  it("ends when the status changed", () => {
    expect(
      stillLooking(lookingState(current), { ...current, status: "reading" }),
    ).toBe(false);
  });

  it("ends when a new read-through began", () => {
    expect(stillLooking(lookingState(current), { ...current, id: "r2" })).toBe(
      false,
    );
  });

  it("holds without a read-through that was stored as none", () => {
    expect(stillLooking(lookingState(null), null)).toBe(true);
    expect(stillLooking(lookingState(null), current)).toBe(false);
  });

  it("does not hold before anything was answered", () => {
    expect(stillLooking(null, null)).toBe(false);
    expect(stillLooking(null, current)).toBe(false);
  });
});
