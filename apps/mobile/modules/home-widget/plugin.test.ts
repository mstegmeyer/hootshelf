import { readFileSync } from "node:fs";
import { languages } from "@hootshelf/locales";
import type { ExportedConfig, XcodeProject } from "expo/config-plugins";
import { describe, expect, test } from "vitest";
import {
  sampleXcodeProject,
  settingsWith,
} from "../../plugins/sample-xcode-project.ts";
import { lightColors } from "../../src/theme.ts";
import {
  androidStrings,
  moduleResources,
  widgetTexts,
  widgetThemeSwift,
  withHomeWidget,
} from "./plugin.ts";

describe("the widget's native texts", () => {
  test("Android escapes what strings.xml treats specially", () => {
    const xml = androidStrings({
      name: `Tom's "books" & <more>`,
      description: "a\\b",
      signedOut: "x",
      wideName: "w",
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

  test("the widget speaks every language of the app", () => {
    expect(Object.keys(widgetTexts).sort()).toEqual(
      Object.keys(languages).sort(),
    );
  });

  test("the wide widget's name is its own in every language", () => {
    for (const { name, wideName } of Object.values(widgetTexts)) {
      expect(wideName).toMatch(new RegExp(`^${name}, .+`));
    }
    expect(widgetTexts.en.wideName).toBe("Reading now, wide");
    expect(widgetTexts.de.wideName).toBe(`${widgetTexts.de.name}, breit`);
    expect(androidStrings(widgetTexts.de)).toContain(
      `<string name="hootshelf_widget_wide_name">Gerade dabei, breit</string>`,
    );
  });

  test("the 4x2 receiver is labelled with the wide name", () => {
    const manifest = readFileSync(
      new URL("./android/src/main/AndroidManifest.xml", import.meta.url),
      "utf8",
    );
    const receiver = (name: string) =>
      manifest
        .split("<receiver")
        .find((block) => block.includes(`.${name}"`)) ?? "";
    expect(receiver("SmallReadingWidget")).toContain(
      `android:label="@string/hootshelf_widget_name"`,
    );
    expect(receiver("MediumReadingWidget")).toContain(
      `android:label="@string/hootshelf_widget_wide_name"`,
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

describe("the widget's target", () => {
  /** What prebuild does to the Xcode project. */
  const addWidget = async (project: XcodeProject) => {
    const config: ExportedConfig = withHomeWidget({
      name: "Sample",
      slug: "sample",
      version: "1.2.3",
      ios: { bundleIdentifier: "a.b", appleTeamId: "TEAM" },
    });
    await config.mods?.ios?.xcodeproj?.({
      ...config,
      modResults: project,
      modRawConfig: config,
      modRequest: {
        projectRoot: "",
        platformProjectRoot: "",
        platform: "ios",
        modName: "xcodeproj",
        introspect: false,
      },
    });
  };

  test("is added with its build settings", async () => {
    const project = sampleXcodeProject();
    await addWidget(project);
    const added = settingsWith(project, "INFOPLIST_FILE");
    expect(added).toHaveLength(2);
    for (const settings of added) {
      expect(settings).toMatchObject({
        INFOPLIST_FILE: `"HootshelfWidget/Info.plist"`,
        PRODUCT_BUNDLE_IDENTIFIER: `"a.b.widget"`,
        MARKETING_VERSION: `"1.2.3"`,
        DEVELOPMENT_TEAM: "TEAM",
      });
    }
  });

  test("stops the build without an app target", async () => {
    const project = sampleXcodeProject({ withApp: false });
    await expect(addWidget(project)).rejects.toThrow(
      "HootshelfWidget: the Xcode project's first target is not an app",
    );
  });

  test("stops the build without build configurations", async () => {
    const project = sampleXcodeProject();
    project.pbxXCConfigurationList = () => ({});
    await expect(addWidget(project)).rejects.toThrow(
      "HootshelfWidget has no build configurations",
    );
  });

  test("stops the build without build settings", async () => {
    const project = sampleXcodeProject();
    project.pbxXCBuildConfigurationSection = () => ({});
    await expect(addWidget(project)).rejects.toThrow("has no settings");
  });
});
