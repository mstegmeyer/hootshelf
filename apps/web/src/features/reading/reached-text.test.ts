import { describe, expect, it } from "vitest";
import { type ReachedTranslate, reachedText } from "./reached-text";

// Shows the key and its values, so the test sees which text was chosen.
const t: ReachedTranslate = (key, values) => `${key} ${JSON.stringify(values)}`;
const none = { page: null, time: null, pageCount: null, duration: null };

describe("reachedText", () => {
  it("gives the page with its total when the book has one", () => {
    expect(reachedText({ ...none, page: 3, pageCount: 10 }, t)).toBe(
      'pageOf {"page":3,"total":10}',
    );
  });

  it("gives the page alone without a total", () => {
    expect(reachedText({ ...none, page: 3 }, t)).toBe('page {"page":3}');
  });

  it("gives the time with its total when the book has one", () => {
    expect(
      reachedText({ ...none, time: 3_600_000, duration: 36_000_000 }, t),
    ).toBe('timeOf {"time":"1:00:00","total":"10:00:00"}');
  });

  it("gives the time alone without a total", () => {
    expect(reachedText({ ...none, time: 3_600_000 }, t)).toBe("1:00:00");
  });

  it("gives nothing when neither a page nor a time is recorded", () => {
    expect(reachedText(none, t)).toBeNull();
    expect(
      reachedText({ ...none, pageCount: 10, duration: 1000 }, t),
    ).toBeNull();
  });
});
