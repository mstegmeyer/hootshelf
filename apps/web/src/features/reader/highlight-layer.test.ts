import { highlightColours, highlightTints } from "@hootshelf/core";
import { expect, test } from "vitest";
import { fillFor } from "./highlight-layer";
import { readerPalettes } from "./settings";

const channels = (hex: string) =>
  [1, 3, 5].map((at) => Number.parseInt(hex.slice(at, at + 2), 16) / 255);

test("paints each tint so that the page shows it", () => {
  for (const theme of ["light", "sepia", "dark"] as const) {
    const { page, colorScheme } = readerPalettes[theme];
    const dark = colorScheme === "dark";
    for (const colour of highlightColours) {
      const tint = highlightTints[theme][colour];
      const paper = channels(page);
      const seen = channels(fillFor(tint, page, dark)).map((fill, i) => {
        const under = paper[i] as number;
        return dark ? 1 - (1 - fill) * (1 - under) : fill * under;
      });
      channels(tint).forEach((wanted, i) => {
        expect(
          Math.abs((seen[i] as number) - wanted) * 255,
          `${theme} ${colour}`,
        ).toBeLessThan(1.5);
      });
    }
  }
});
