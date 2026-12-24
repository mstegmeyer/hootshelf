import { expect, test } from "vitest";
import {
  countedScreen,
  isCounted,
  progressionFor,
  shareShown,
  showsShare,
} from "./counted-screen.ts";

// Pictures at the front: a tenth of the screens pass before the text does.
const last = countedScreen({
  href: "OEBPS/one.xhtml",
  progression: 0.3,
  before: "",
  text: "x".repeat(20),
  after: "",
  from: 200,
  length: 1000,
});

test("counts a screen by the text before it, not by the screens", () => {
  expect(last).toMatchObject({ share: 0.2, reach: 0.22 });
  const same = { href: "OEBPS/one.xhtml", progression: 0.3 };
  expect(isCounted(last, same)).toBe(true);
  expect(shareShown(last, same)).toEqual({ share: 0.2, reach: 0.22 });
});

test("goes by the screens in a file without text", () => {
  const plate = countedScreen({
    href: "plate.xhtml",
    progression: 0.5,
    before: "",
    text: "",
    after: "",
    from: 0,
    length: 0,
  });
  expect(plate.share).toBe(0.5);
});

test("until a screen's text is known goes on from the last one of its file", () => {
  const next = { href: "OEBPS/one.xhtml", progression: 0.32 };
  expect(isCounted(last, next)).toBe(false);
  expect(shareShown(last, next).share).toBeCloseTo(0.22);
  const other = { href: "OEBPS/two.xhtml", progression: 0.32 };
  expect(shareShown(last, other).share).toBe(0.32);
  expect(shareShown(null, next).share).toBe(0.32);
});

test("looks for a text further on by how far text and screens are apart", () => {
  const target = { href: "OEBPS/one.xhtml", share: 0.5 };
  expect(progressionFor(last, target)).toBeCloseTo(0.6);
  expect(progressionFor(null, target)).toBe(0.5);
  expect(progressionFor(last, { ...target, share: 0.95 })).toBe(1);
});

test("tells whether the screen shows the text at a share", () => {
  const at = (share: number) =>
    showsShare(last, { href: "OEBPS/one.xhtml", share });
  expect([at(0.19), at(0.2), at(0.21), at(0.22)]).toEqual([
    false,
    true,
    true,
    false,
  ]);
});
