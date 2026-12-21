import { readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";
import { lightColors } from "../../src/theme.ts";
import {
  androidStrings,
  moduleResources,
  widgetTexts,
  widgetThemeSwift,
} from "./plugin.ts";

describe("the widget's native texts", () => {
  test("Android escapes what strings.xml treats specially", () => {
    const xml = androidStrings({
      name: `Tom's "books" & <more>`,
      description: "a\\b",
      signedOut: "x",
      preview: { title: "t", reading: "r", listening: "l" },
    });
    expect(xml).toContain(
      `<string name="hootshelf_widget_name">Tom\\'s \\"books\\" &amp; &lt;more&gt;</string>`,
    );
    expect(xml).toContain(
      `<string name="hootshelf_widget_description">a\\\\b</string>`,
    );
    expect(xml).toContain(
      `<string name="hootshelf_widget_signed_out">x</string>`,
    );
    expect(xml).toContain(
      `<string name="hootshelf_widget_preview_listening">l</string>`,
    );
  });

  test("iOS gets every language's texts and the theme's colours", () => {
    const swift = widgetThemeSwift();
    for (const texts of Object.values(widgetTexts)) {
      expect(swift).toContain(JSON.stringify(texts.signedOut));
    }
    // The light ground, #fbfbf9.
    expect(lightColors.ground).toBe("#fbfbf9");
    expect(swift).toContain(
      "UIColor(red: 0.984, green: 0.984, blue: 0.976, alpha: 1)",
    );
  });

  test("the module's Android resources match the locales and the theme", () => {
    for (const [path, content] of Object.entries(moduleResources())) {
      const file = new URL(`./android/src/main/res/${path}`, import.meta.url);
      // After changing a text or colour, write moduleResources() to the files.
      expect(readFileSync(file, "utf8"), path).toBe(content);
    }
  });
});
