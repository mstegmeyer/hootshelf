import { contrast, coverTones } from "@hootshelf/core";
import { describe, expect, it } from "vitest";
import page from "../index.html?raw";
import manifest from "../public/manifest.webmanifest?raw";
import startScript from "../public/theme.js?raw";
import { roomColor } from "./lib/room";
import { pageColors, pine } from "./lib/theme";
import styles from "./styles.css?raw";

type Colours = Record<string, string>;

/** The colours set between the braces that follow `opening`. */
function coloursIn(opening: string): Colours {
  const [, block = ""] = styles.split(`${opening} {`);
  const [own = ""] = block.split("}");
  return Object.fromEntries(
    [...own.matchAll(/--color-([a-z-]+): (#[0-9a-f]{6});/g)].map(
      ([, name, value]) => [name, value],
    ),
  );
}

const light = coloursIn("@theme");
const chosenDark = coloursIn(':root[data-theme="dark"]');
const deviceDark = coloursIn(':root:not([data-theme="light"])');
const sets = { light, dark: { ...light, ...chosenDark } };

it("has the same dark set for the device's choice and for one's own", () => {
  expect(Object.keys(chosenDark).length).toBeGreaterThan(15);
  expect(deviceDark).toEqual(chosenDark);
});

describe.each(["light", "dark"] as const)("the %s set", (name) => {
  const colour = (token: string) => {
    const value = sets[name][token];
    if (!value) throw new Error(`styles.css has no colour "${token}"`);
    return value;
  };

  it.each([
    ["ink", "ground", 7],
    ["ink", "chip-hover", 7],
    ["ink-muted", "ground", 4.5],
    ["ink-muted", "raised", 4.5],
    ["ink-muted", "chip", 4.5],
    ["ink-muted", "segment", 4.5],
    ["ink", "thumb", 7],
    ["accent", "ground", 4.5],
    ["accent", "surface", 4.5],
    ["accent", "chip", 4.5],
    ["accent", "accent-tint", 4.5],
    ["on-accent", "accent", 4.5],
    ["on-accent", "accent-hover", 4.5],
    ["on-ink", "ink", 7],
    ["accent-on-ink", "ink", 4.5],
    ["on-ink", "danger", 4.5],
    ["lent", "surface", 4.5],
    ["lent", "lent-tint", 4.5],
    ["danger", "ground", 4.5],
    ["danger", "surface", 4.5],
    ["danger", "danger-tint", 4.5],
    ["danger", "danger-tint-hover", 4.5],
    ["control", "surface", 3],
    ["control", "ground", 3],
    ["control", "segment", 3],
    ["read", "surface", 3],
    ["heard", "surface", 3],
  ] as const)("lets one see %s on %s", (text, ground, least) => {
    expect(contrast(colour(text), colour(ground))).toBeGreaterThanOrEqual(
      least,
    );
  });

  it("is behind the browser's own bars too", () => {
    const ground = colour("ground");
    expect(pageColors.ground[name]).toBe(ground);
    expect(pageColors.surface[name]).toBe(colour("surface"));
    expect(page).toContain(`content="${ground}"`);
    expect(startScript).toContain(`"${ground}"`);
  });
});

it("starts the installed app on the light ground", () => {
  expect(JSON.parse(manifest)).toMatchObject({
    background_color: light.ground,
    theme_color: light.ground,
  });
});

describe("the room", () => {
  it("is pine without a book, in both sets", () => {
    expect(roomColor(null)).toBe(pine);
    expect(light.pine).toBe(pine);
    expect(chosenDark).not.toHaveProperty("pine");
    expect(styles).toContain(`initial-value: ${light.pine};`);
  });

  it.each(["#8dbb55", "#c81e1e", "#f5e642", "#1e64c8", "#ffffff", "#000000"])(
    "carries white text for a cover in %s",
    (tone) => {
      expect(roomColor(tone)).toBe(coverTones(tone).deep);
      expect(contrast("#ffffff", roomColor(tone))).toBeGreaterThanOrEqual(7);
    },
  );
});
