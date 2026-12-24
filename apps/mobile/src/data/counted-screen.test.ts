import { describe, expect, test } from "vitest";
import {
  correction,
  countedScreen,
  isCounted,
  progressionFor,
  seek,
  shareShown,
  showsShare,
  soughtAfter,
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

describe("a jump to a place in the text", () => {
  const { href } = last;

  test("goes on from the page it arrived at, however long the file took", () => {
    const arrived = soughtAfter(seek({ href, share: 0.5 }, 0), last, 9000);
    const { sought, again } = correction(arrived, last, 9300);
    expect(again).toBe(true);
    const there = soughtAfter(sought, last, 9400);
    expect(
      correction(there, { ...last, share: 0.49, reach: 0.51 }, 9700),
    ).toEqual({ sought: null, again: false });
  });

  test("waits through reports from the file it left", () => {
    const sought = seek({ href: "OEBPS/two.xhtml", share: 0.5 }, 0);
    expect(soughtAfter(sought, last, 100)).toBe(sought);
    expect(correction(sought, last, 100)).toEqual({ sought, again: false });
  });

  test("leaves alone a page turned to later, and one it cannot reach", () => {
    const arrived = soughtAfter(seek({ href, share: 0.5 }, 0), last, 100);
    expect(soughtAfter(arrived, last, 3000)).toBeNull();
    expect(correction(arrived, last, 3000).again).toBe(false);
    expect(soughtAfter(seek({ href, share: 0.5 }, 0), last, 60_000)).toBeNull();
    const first = correction(arrived, last, 200);
    const second = correction(first.sought, last, 300);
    expect(second.again).toBe(true);
    expect(correction(second.sought, last, 400).again).toBe(false);
  });
});
