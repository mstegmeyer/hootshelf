import { expect, it } from "vitest";
import { transitionTypes } from "./page-transition";

it("fades from one page to another", () => {
  expect(transitionTypes({ pathChanged: true }, false)).toEqual(["page"]);
});

it("stands still when only the filters changed", () => {
  expect(transitionTypes({ pathChanged: false }, false)).toBe(false);
});

it("leaves a page alone that the browser itself has moved in", () => {
  expect(transitionTypes({ pathChanged: true }, true)).toBe(false);
  expect(transitionTypes({ pathChanged: false }, true)).toBe(false);
});
