import { maxBookBatch } from "@hootshelf/core";
import { describe, expect, it } from "vitest";
import {
  inParts,
  moveOutcome,
  ranged,
  selectedShown,
  toggled,
  withAll,
} from "./selection";

describe("library selection", () => {
  it("toggles a book in and out", () => {
    const one = toggled(new Set(), "a");
    expect([...one]).toEqual(["a"]);
    expect([...toggled(one, "b")]).toEqual(["a", "b"]);
    expect([...toggled(one, "a")]).toEqual([]);
  });

  it("takes the range from the book chosen before, on or off", () => {
    const shown = ["a", "b", "c", "d", "e"];
    const on = ranged(new Set(["b"]), shown, "b", "d");
    expect([...on].sort()).toEqual(["b", "c", "d"]);
    expect([...ranged(on, shown, "d", "c")]).toEqual(["b"]);
    expect([...ranged(new Set(), shown, "d", "b")].sort()).toEqual([
      "b",
      "c",
      "d",
    ]);
    // The book before is gone: only the one pressed changes.
    expect([...ranged(new Set(), shown, "x", "c")]).toEqual(["c"]);
  });

  it("leaves the selection it was given as it is", () => {
    const selection = new Set(["a"]);
    toggled(selection, "b");
    withAll(selection, ["c"]);
    expect([...selection]).toEqual(["a"]);
  });

  it("selects all shown books on top of those selected", () => {
    expect([...withAll(new Set(["x", "a"]), ["a", "b"])]).toEqual([
      "x",
      "a",
      "b",
    ]);
  });

  it("acts only on the selected books still shown, in their order", () => {
    expect(selectedShown(new Set(["c", "gone", "a"]), ["a", "b", "c"])).toEqual(
      ["a", "c"],
    );
  });

  it("counts the books moved and those skipped", () => {
    expect(moveOutcome(["a", "b", "c"], { skipped: ["b"] })).toEqual({
      moved: 2,
      skipped: 1,
    });
    expect(moveOutcome(["a"], { skipped: [] })).toEqual({
      moved: 1,
      skipped: 0,
    });
  });
});

describe("inParts", () => {
  const many = Array.from({ length: 2 * maxBookBatch + 1 }, (_, i) => i);

  it("sends what one request cannot take in several", async () => {
    const done = await inParts(many, async (part) => part.length);
    expect(done.answers).toEqual([maxBookBatch, maxBookBatch, 1]);
    expect(done.sent).toEqual(many);
    expect(done.error).toBeUndefined();
  });

  it("keeps what was done before a part failed", async () => {
    const done = await inParts(many, async (part) => {
      if (part[0] !== 0) throw new Error("offline");
      return part.length;
    });
    expect(done.answers).toEqual([maxBookBatch]);
    expect(done.sent).toHaveLength(maxBookBatch);
    expect(done.error?.message).toBe("offline");
  });

  it("fails as the request does when nothing was done", async () => {
    await expect(
      inParts(many, () => Promise.reject(new Error("offline"))),
    ).rejects.toThrow("offline");
  });
});
