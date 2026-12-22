import { describe, expect, test } from "vitest";
import { followAppearance } from "./accent-theme.ts";

const styles = (name: string) => ({
  resources: {
    style: [{ $: { name, parent: "Theme.AppCompat.Light" }, item: [] }],
  },
});

describe("the Android theme", () => {
  test("follows the appearance and takes the accent", () => {
    const sample = styles("AppTheme");
    followAppearance(sample);
    expect(sample.resources.style[0]).toEqual({
      $: { name: "AppTheme", parent: "Theme.AppCompat.DayNight.NoActionBar" },
      item: [{ $: { name: "colorAccent" }, _: "@color/hootshelfAccent" }],
    });
  });

  test("stops the build without AppTheme", () => {
    expect(() => followAppearance(styles("Other"))).toThrow("no AppTheme");
  });
});
