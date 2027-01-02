import { expect, test } from "vitest";
import { isStillAt, placeOfPress, showPath } from "./path-trail.ts";

test("a press on a page is still there until something else is opened", () => {
  showPath("/book/1");
  const place = placeOfPress();
  expect(isStillAt(place)).toBe(true);
  showPath("/journal");
  expect(isStillAt(place)).toBe(false);
});

test("a press in a sheet that closes belongs to the page beneath it", () => {
  showPath("/book/1");
  showPath("/progress");
  const place = placeOfPress();
  showPath("/book/1");
  expect(isStillAt(place)).toBe(true);
});
