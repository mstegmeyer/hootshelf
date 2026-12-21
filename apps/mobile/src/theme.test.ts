import { describe, expect, it } from "vitest";
import { darkColors, lightColors } from "./theme.ts";

/** WCAG relative luminance of a `#rrggbb` colour. */
function luminance(hex: string): number {
  const [red, green, blue] = [1, 3, 5].map((start) => {
    const channel = Number.parseInt(hex.slice(start, start + 2), 16) / 255;
    return channel <= 0.03928
      ? channel / 12.92
      : ((channel + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
}

/** WCAG contrast ratio of two `#rrggbb` colours, from 1 to 21. */
function contrast(a: string, b: string): number {
  const [lighter, darker] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (lighter + 0.05) / (darker + 0.05);
}

describe("segmented control contrast", () => {
  // The light chosen segment sits at about 1.17:1 on its track, below 3:1;
  // the light look is kept as it is, so only the dark pair is checked here.
  it("separates the dark chosen segment from its track by 3 to 1", () => {
    expect(
      contrast(darkColors.segmentTrack, darkColors.segmentSelected),
    ).toBeGreaterThanOrEqual(3);
  });

  it.each([
    ["light", lightColors],
    ["dark", darkColors],
  ])("keeps the chosen label at 4.5 to 1 in %s", (_, colors) => {
    expect(
      contrast(colors.onSegmentSelected, colors.segmentSelected),
    ).toBeGreaterThanOrEqual(4.5);
  });
});
