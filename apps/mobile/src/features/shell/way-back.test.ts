import { expect, it } from "vitest";
import { createWayBack } from "./way-back.ts";

/** A window of 700 points, with a title bar of 100 above the contents. */
const page = (contents: number) => {
  const way = createWayBack();
  const scrollTo = (y: number) =>
    way.scrolled({
      contentOffset: { x: 0, y },
      contentSize: { width: 390, height: contents },
      layoutMeasurement: { width: 390, height: 700 },
    });
  return { ...way, scrollTo };
};

it("leads back to the end of the contents", () => {
  const { scrollTo, touched, focused, closes } = page(1000);
  scrollTo(250);
  touched();
  focused();
  scrollTo(500);
  expect(closes()).toBe(300);
});

it("leads back to where the page rested beyond that, above a tab bar", () => {
  const { scrollTo, touched, focused, closes } = page(1000);
  scrollTo(380);
  touched();
  focused();
  scrollTo(500);
  expect(closes()).toBe(380);
});

it("leads a page shorter than the window back under the title bar", () => {
  const { scrollTo, touched, focused, closes } = page(400);
  scrollTo(-100);
  touched();
  focused();
  scrollTo(60);
  expect(closes()).toBe(-100);
});

it("knows of contents that grew since the page was last scrolled", () => {
  const { scrollTo, touched, focused, resized, closes } = page(1000);
  scrollTo(300);
  touched();
  focused();
  scrollTo(500);
  resized(1150);
  expect(closes()).toBe(450);
});

it("leaves a page alone that is not past its end", () => {
  const { scrollTo, touched, focused, closes } = page(1000);
  scrollTo(-100);
  touched();
  focused();
  scrollTo(200);
  expect(closes()).toBeNull();
});

it("leaves a page alone when the keyboard was for a field elsewhere", () => {
  const { scrollTo, touched, focused, closes } = page(1000);
  scrollTo(0);
  touched();
  scrollTo(500);
  expect(closes()).toBeNull();
  focused();
  expect(closes()).toBe(300);
  expect(closes()).toBeNull();
});
