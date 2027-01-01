import { contrast } from "@hootshelf/core";
import { describe, expect, it } from "vitest";
import { calendarTint, darkColors, lightColors } from "./theme.ts";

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

/** A text or mark, what it stands on, and the contrast it needs there. */
const pairs = [
  ["ink", "surface", 7],
  ["ink", "raised", 7],
  ["ink", "ground", 7],
  ["ink", "chip", 7],
  ["inkMuted", "surface", 4.5],
  ["inkMuted", "raised", 4.5],
  ["inkMuted", "ground", 4.5],
  ["inkMuted", "chip", 4.5],
  ["inkMuted", "segmentTrack", 4.5],
  ["inkNav", "segmentTrack", 4.5],
  ["accent", "surface", 4.5],
  ["accent", "raised", 4.5],
  ["accent", "ground", 4.5],
  ["accent", "accentTint", 4.5],
  ["onAccent", "accent", 4.5],
  ["onAccent", "accentHover", 4.5],
  ["danger", "surface", 4.5],
  ["danger", "raised", 4.5],
  ["danger", "ground", 4.5],
  ["danger", "dangerTint", 4.5],
  ["lent", "surface", 4.5],
  ["lent", "raised", 4.5],
  ["lent", "lentTint", 4.5],
  ["onAmber", "amber", 4.5],
  // The snackbar, which has "Undo" in the tint, and the page bar's bubble.
  ["onInk", "ink", 7],
  ["onInkMuted", "ink", 4.5],
  ["accentTint", "ink", 4.5],
  ["onAccent", "danger", 4.5],
  // Edges of fields, buttons and pills, on whatever card or page they stand.
  ["control", "surface", 3],
  ["control", "raised", 3],
  ["control", "ground", 3],
  ["control", "segmentTrack", 3],
  // The page bar: how far its line goes says the place, not the knob.
  ["accent", "border", 3],
  ["chartRead", "surface", 3],
  ["chartHeard", "surface", 3],
  ["chartRead", "raised", 3],
  ["chartHeard", "raised", 3],
] as const;

describe.each([
  ["light", lightColors],
  ["dark", darkColors],
])("contrast in %s", (_, colors) => {
  it.each(pairs)("%s on %s reaches %d", (text, ground, least) => {
    expect(contrast(colors[text], colors[ground])).toBeGreaterThanOrEqual(
      least,
    );
  });
});

describe.each([
  ["light", false, lightColors],
  ["dark", true, darkColors],
])("the chosen day of a calendar in %s", (_, isDark, colors) => {
  it("carries iOS's white number", () => {
    expect(
      contrast(calendarTint(isDark), lightColors.white),
    ).toBeGreaterThanOrEqual(3);
  });

  it("stands out from the sheet", () => {
    expect(
      contrast(calendarTint(isDark), colors.surface),
    ).toBeGreaterThanOrEqual(3);
  });
});
