import { describe, expect, it } from "vitest";
import { chapterTicks, playerLayout } from "./player-layout.ts";

const phone = {
  height: 874,
  width: 402,
  fontScale: 1,
  transcript: false,
  note: false,
};

describe("playerLayout", () => {
  it("gives the cover its full size on an iPhone 17", () => {
    expect(playerLayout(phone)).toEqual({
      cover: 222,
      beside: false,
      inPlace: false,
    });
  });

  it("shrinks the cover on a short window", () => {
    const { cover } = playerLayout({ ...phone, height: 667, width: 375 });
    expect(cover).toBeLessThan(222);
    expect(cover).toBeGreaterThanOrEqual(88);
  });

  it("lets the cover give way to large text, but not below 88", () => {
    expect(playerLayout({ ...phone, height: 667, fontScale: 3 }).cover).toBe(
      88,
    );
    expect(playerLayout({ ...phone, fontScale: 3 }).cover).toBeLessThan(222);
  });

  it("keeps the cover as small as the title beside a transcript", () => {
    expect(playerLayout({ ...phone, transcript: true }).cover).toBe(52);
  });

  it("stands the two beside each other from 640 wide", () => {
    expect(playerLayout({ ...phone, width: 639 }).beside).toBe(false);
    expect(playerLayout({ ...phone, width: 640, transcript: true })).toEqual({
      cover: 222,
      beside: true,
      inPlace: false,
    });
  });

  it.each([
    ["folded", 660, 450],
    ["unfolded", 660, 652],
  ])(
    "leaves room for a title of two lines on an iPhone Duo that is %s",
    (_, height, width) => {
      expect(playerLayout({ ...phone, height, width }).cover).toBe(132);
    },
  );

  it.each([
    ["an iPhone SE", 647, 375],
    ["an iPhone 17", 812, 402],
    ["a card beside", 700, 700],
  ])(
    "makes the cover give way while a note is typed on %s",
    (_, height, width) => {
      const layout = playerLayout({
        ...phone,
        height,
        width,
        fontScale: 2,
        note: true,
      });
      expect(layout).toMatchObject({ cover: 52, inPlace: true });
    },
  );
});

describe("chapterTicks", () => {
  it("marks where each chapter but the first begins", () => {
    expect(
      chapterTicks([{ start: 0 }, { start: 250 }, { start: 500 }], 1000),
    ).toEqual([0.25, 0.5]);
  });

  it("marks nothing without chapters or a length", () => {
    expect(chapterTicks([], 1000)).toEqual([]);
    expect(chapterTicks([{ start: 0 }, { start: 5 }], 0)).toEqual([]);
  });
});
