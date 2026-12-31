import { describe, expect, it } from "vitest";
import { contrast, coverTone, coverTones, toneOf } from "./cover-tone.ts";

type Rgb = [number, number, number];

const white: Rgb = [255, 255, 255];
const red: Rgb = [200, 30, 30];
const blue: Rgb = [40, 70, 160];

/** A picture of so many pixels of each colour. */
const picture = (...areas: [count: number, colour: Rgb][]) =>
  Uint8Array.from(
    areas.flatMap(([count, colour]) =>
      Array.from({ length: count }, () => colour).flat(),
    ),
  );

/** The same picture with each channel up to `most` brighter or darker. */
function noisy(pixels: Uint8Array, most: number): Uint8Array {
  let seed = 7;
  const random = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
  return pixels.map((value) =>
    Math.min(255, Math.max(0, Math.round(value + (random() * 2 - 1) * most))),
  );
}

const channels = (hex: string) =>
  [1, 3, 5].map((at) => Number.parseInt(hex.slice(at, at + 2), 16)) as Rgb;

const isGrey = (hex: string) => {
  const [r, g, b] = channels(hex);
  return r === g && g === b;
};

describe("contrast", () => {
  it("goes from 1 to 21, whichever colour comes first", () => {
    expect(contrast("#000000", "#ffffff")).toBeCloseTo(21);
    expect(contrast("#ffffff", "#000000")).toBeCloseTo(21);
    expect(contrast("#d4321f", "#d4321f")).toBe(1);
  });
});

describe("coverTone", () => {
  it("finds the colour of a cover that has only one", () => {
    expect(coverTone(picture([100, red]))).toBe("#c81e1e");
  });

  it("finds none in white, black and grey", () => {
    expect(coverTone(picture([100, white]))).toBeNull();
    expect(
      coverTone(picture([50, [0, 0, 0]], [50, [128, 128, 128]])),
    ).toBeNull();
  });

  it("takes the colour of a small title on white paper", () => {
    expect(coverTone(picture([95, white], [5, red]))).toBe("#c81e1e");
  });

  it("overlooks a few stray pixels", () => {
    expect(coverTone(picture([99, white], [1, red]))).toBeNull();
  });

  it("takes the larger of two equally strong colours", () => {
    expect(coverTone(picture([70, blue], [30, red]))).toBe("#2846a0");
    expect(coverTone(picture([30, blue], [70, red]))).toBe("#c81e1e");
  });

  it.each<[string, Rgb, number, Rgb]>([
    ["dark red with blue", [140, 25, 32], 65, blue],
    ["brick with gold", [170, 42, 47], 60, [225, 170, 50]],
    ["a red on both sides of 0 degrees with blue", [180, 30, 98], 60, blue],
  ])("keeps the shades of one colour together: %s", (_, main, share, other) => {
    const pixels = picture([share * 24, main], [(100 - share) * 24, other]);
    for (const noise of [3, 8]) {
      const tone = coverTone(noisy(pixels, noise)) ?? "";
      channels(tone).forEach((value, at) => {
        expect(Math.abs(value - (main[at] ?? 0)), tone).toBeLessThan(8);
      });
    }
  });

  it("prefers a strong colour to a larger pale one", () => {
    expect(coverTone(picture([70, [240, 225, 195]], [30, red]))).toBe(
      "#c81e1e",
    );
  });
});

describe("coverTones", () => {
  const expectReadable = (tone: string) => {
    const { spine, deep, tint, ink } = coverTones(tone);
    expect(contrast("#ffffff", deep), tone).toBeGreaterThanOrEqual(7);
    expect(contrast(ink, spine), tone).toBeGreaterThanOrEqual(4.5);
    expect(contrast("#14201b", tint), tone).toBeGreaterThanOrEqual(10);
  };

  it.each(["#d4321f", "#8dbb55", "#2e4166", "#ffffff", "#000000"])(
    "keeps text readable on the tones of %s",
    expectReadable,
  );

  it("keeps text readable whatever the tone", () => {
    const levels = ["00", "33", "66", "99", "cc", "ff"];
    for (const red of levels) {
      for (const green of levels) {
        for (const blue of levels) expectReadable(`#${red}${green}${blue}`);
      }
    }
  });

  it("keeps a tone that text is readable on as the spine", () => {
    expect(coverTones("#2e4166")).toMatchObject({
      spine: "#2e4166",
      ink: "#ffffff",
    });
    expect(coverTones("#8dbb55")).toMatchObject({
      spine: "#8dbb55",
      ink: "#14201b",
    });
  });

  it("keeps the hue of the tone in all its colours", () => {
    const { spine, deep, tint } = coverTones("#2e4166");
    for (const hex of [spine, deep, tint]) {
      const [red, green, blue] = channels(hex);
      expect(blue).toBeGreaterThan(green);
      expect(green).toBeGreaterThan(red);
    }
  });

  it("gives a grey tone grey colours", () => {
    for (const tone of ["#ffffff", "#808080", "#000000"]) {
      const { spine, deep, tint } = coverTones(tone);
      expect([spine, deep, tint].filter((hex) => !isGrey(hex))).toEqual([]);
    }
  });
});

describe("toneOf", () => {
  it("reads the tone from a cover's address", () => {
    const path = "/api/v1/books/1/cover?size=thumb&v=a.jpg&c=d4321f";
    expect(toneOf(path)).toBe("#d4321f");
    expect(toneOf(`https://books.example.org${path}`)).toBe("#d4321f");
    expect(toneOf("/api/v1/books/1/cover?c=D4321F&v=a.jpg")).toBe("#d4321f");
  });

  it("finds none in an address without one", () => {
    expect(toneOf("/api/v1/books/1/cover?size=thumb&v=a.jpg")).toBeNull();
    expect(toneOf(null)).toBeNull();
    expect(toneOf("")).toBeNull();
  });

  it.each([
    "/cover?c=",
    "/cover?c=d43",
    "/cover?c=d4321f0",
    "/cover?c=d4321g",
    "/cover?c=%23d4321f",
    "/cover?c=d4321f;color:red",
    "/cover?c=d4321f\n",
    "/cover?abc=d4321f",
    "/cover#?c=d4321f",
    "/cover&c=d4321f",
  ])("takes nothing but six hex digits of the query: %j", (address) => {
    expect(toneOf(address)).toBeNull();
  });
});
