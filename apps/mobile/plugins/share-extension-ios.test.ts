import { readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";
import { sampleXcodeProject, settingsWith } from "./sample-xcode-project.ts";
import { addShareExtension } from "./share-extension-ios.ts";

const extension = {
  bundleId: "a.b.share",
  version: "1.2.3",
  buildNumber: "7",
  teamId: "TEAM",
};

describe("the share extension's target", () => {
  test("is added with its build settings", () => {
    const project = sampleXcodeProject();
    addShareExtension(project, extension);
    const added = settingsWith(project, "INFOPLIST_FILE");
    expect(added).toHaveLength(2);
    for (const settings of added) {
      expect(settings).toMatchObject({
        INFOPLIST_FILE: `"HootshelfShare/Info.plist"`,
        PRODUCT_BUNDLE_IDENTIFIER: `"a.b.share"`,
        MARKETING_VERSION: `"1.2.3"`,
        DEVELOPMENT_TEAM: "TEAM",
      });
    }
  });

  test("stops the build without an app target", () => {
    const project = sampleXcodeProject({ withApp: false });
    expect(() => addShareExtension(project, extension)).toThrow(
      "first target is not an app",
    );
  });

  test("stops the build without build configurations", () => {
    const project = sampleXcodeProject();
    project.pbxXCConfigurationList = () => ({});
    expect(() => addShareExtension(project, extension)).toThrow(
      "no build configurations",
    );
  });

  test("stops the build without build settings", () => {
    const project = sampleXcodeProject();
    project.pbxXCBuildConfigurationSection = () => ({});
    expect(() => addShareExtension(project, extension)).toThrow(
      "has no settings",
    );
  });
});

test("the preprocessor reads the ISBN from the page's JSON-LD", () => {
  const source = readFileSync(
    new URL("./share-extension/SharePreprocessor.js", import.meta.url),
    "utf8",
  );
  const document = {
    URL: "https://shop.test/book",
    title: "Momo",
    querySelectorAll: () => [{ textContent: '{"isbn": "9783522202558"}' }],
    querySelector: () => null,
  };
  const preprocessor = new Function(
    "document",
    `${source}return ExtensionPreprocessingJS;`,
  )(document);
  let result: unknown;
  preprocessor.run({
    completionFunction: (value: unknown) => {
      result = value;
    },
  });
  expect(result).toEqual({
    url: "https://shop.test/book",
    title: "Momo",
    isbn: "9783522202558",
  });
});
