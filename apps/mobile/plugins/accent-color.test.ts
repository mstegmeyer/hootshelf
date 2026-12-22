import { describe, expect, test } from "vitest";
import { accentColorSet, setAccentColorName } from "./accent-color.ts";
import { sampleXcodeProject, settingsWith } from "./sample-xcode-project.ts";

const key = "ASSETCATALOG_COMPILER_GLOBAL_ACCENT_COLOR_NAME";

test("writes the accent with its dark variant", () => {
  const { colors } = JSON.parse(
    accentColorSet({ light: "#102030", dark: "#a0b0c0" }),
  );
  expect(colors[0].color.components).toMatchObject({ red: "0x10" });
  expect(colors[1].color.components).toMatchObject({ blue: "0xc0" });
});

describe("the accent colour's name", () => {
  test("is set on the app target", () => {
    const project = sampleXcodeProject();
    setAccentColorName(project, "Sample");
    expect(settingsWith(project, key)).toHaveLength(1);
  });

  test("stops the build without that target", () => {
    const project = sampleXcodeProject({ withApp: false });
    expect(() => setAccentColorName(project, "Sample")).toThrow(
      "no target Sample",
    );
  });
});
