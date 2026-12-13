import { describe, expect, it } from "vitest";
import { isAtEnd } from "../../data/pages.ts";
import { visibleRangeOf } from "./viewport.ts";

describe("visibleRangeOf", () => {
  it("reaches one screen into the file", () => {
    const range = visibleRangeOf({
      start: 0.25,
      progression: 0.5,
      span: 0.1,
      resourceStart: 0.2,
      resourceEnd: 0.3,
    });
    expect(range.start).toBe(0.25);
    expect(range.end).toBeCloseTo(0.26, 9);
  });

  it("ends where the next file starts on a chapter's last screen", () => {
    expect(
      visibleRangeOf({
        start: 0.29,
        progression: 0.9,
        span: 0.1,
        resourceStart: 0.2,
        resourceEnd: 0.3,
      }).end,
    ).toBe(0.3);
  });

  it("ends at the book's end on its last screen despite rounding", () => {
    const range = visibleRangeOf({
      start: 0.97,
      progression: 0.9004,
      span: 0.0995,
      resourceStart: 0.8,
      resourceEnd: 1,
    });
    expect(range.end).toBe(1);
    expect(isAtEnd(range)).toBe(true);
  });

  it("is not at the end one screen before the last", () => {
    const range = visibleRangeOf({
      start: 0.95,
      progression: 0.8,
      span: 0.0995,
      resourceStart: 0.8,
      resourceEnd: 1,
    });
    expect(range.end).toBeCloseTo(0.9799, 9);
    expect(isAtEnd(range)).toBe(false);
  });

  it("takes a file shorter than a screen to its end", () => {
    expect(
      visibleRangeOf({
        start: 0.4,
        progression: 0,
        span: 1.6,
        resourceStart: 0.4,
        resourceEnd: 0.41,
      }).end,
    ).toBe(0.41);
  });

  it("never ends before it starts", () => {
    expect(
      visibleRangeOf({
        start: 0.5,
        progression: 0,
        span: 0,
        resourceStart: 0.45,
        resourceEnd: 0.6,
      }).end,
    ).toBe(0.5);
  });
});
