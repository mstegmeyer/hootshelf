import { describe, expect, it } from "vitest";
import { selectedShown, toggled, withAll } from "./selection";

describe("library selection", () => {
  it("toggles a book in and out", () => {
    const one = toggled(new Set(), "a");
    expect([...one]).toEqual(["a"]);
    expect([...toggled(one, "b")]).toEqual(["a", "b"]);
    expect([...toggled(one, "a")]).toEqual([]);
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
});
