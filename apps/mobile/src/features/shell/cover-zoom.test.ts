import { expect, test } from "vitest";
import { zoomsCover } from "./cover-zoom.ts";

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
