import { expect, test } from "vitest";
import { coverPress, zoomsCover } from "./cover-zoom.ts";

const iPhone = { os: "ios", version: "26.0", isStill: false, isBeside: false };

test("a cover grows into its page on iOS 18 and later", () => {
  expect(zoomsCover(iPhone)).toBe(true);
  expect(zoomsCover({ ...iPhone, version: "18.0" })).toBe(true);
});

test("everywhere else a book opens as the system opens a page", () => {
  expect(zoomsCover({ ...iPhone, os: "android", version: 35 })).toBe(false);
  expect(zoomsCover({ ...iPhone, version: "17.7" })).toBe(false);
  expect(zoomsCover({ ...iPhone, isStill: true })).toBe(false);
  expect(zoomsCover({ ...iPhone, isBeside: true })).toBe(false);
});

test("a press while the page is opening opens no second one", () => {
  expect(coverPress({ isFocused: true, hasPane: false })).toBe("follow");
  expect(coverPress({ isFocused: false, hasPane: false })).toBe("ignore");
  expect(coverPress({ isFocused: false, hasPane: true })).toBe("ignore");
});

test("a book shows beside the list where a pane has come since", () => {
  expect(coverPress({ isFocused: true, hasPane: true })).toBe("beside");
});
