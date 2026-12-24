import { describe, expect, test } from "vitest";
import { addReadiumPods, screenRounding } from "./readium-pods.ts";

const podfile = `require File.join(x, "scripts/react_native_pods")
target 'App' do
  use_expo_modules!
  post_install do |installer|
    react_native_post_install(
      installer,
    )
  end
end
`;

describe("Readium's pods", () => {
  test("are linked in the Podfile, once", () => {
    const patched = addReadiumPods(podfile);
    expect(patched).toMatch(
      /^source 'https:\/\/github.com\/readium\/podspecs'/,
    );
    expect(patched).toContain("use_expo_modules!\n  readium_pods\n");
    expect(patched).toContain("    )\n    readium_post_install(installer)\n");
    expect(addReadiumPods(patched)).toBe(patched);
  });

  test("stop the build without the expected lines", () => {
    expect(() => addReadiumPods("target 'App' do\nend\n")).toThrow(
      "react_native_pods require not found",
    );
    expect(() =>
      addReadiumPods(podfile.replace("use_expo_modules!", "")),
    ).toThrow("use_expo_modules! not found");
  });
});

describe("Readium's rounding of a place to a whole screen", () => {
  // As the script of Readium 3.11.1 has it: T tells right-to-left, O is the
  // screen's width, 0 until a frame after the file has loaded.
  const shipped = "function I(t){const e=t+(T()?-1:1);return e-e%O}";
  const rounded = (script: string, offset: number, knownWidth: number) =>
    new Function("window", "T", "O", `${script};return I(${offset})`)(
      { innerWidth: 402 },
      () => false,
      knownWidth,
    );
  const fixed = shipped.replace(screenRounding.shipped, screenRounding.live);

  test("finds the saved place before the width is known", () => {
    expect(rounded(shipped, 4880, 0)).toBeNaN();
    expect(rounded(fixed, 4880, 0)).toBe(4824);
  });

  test("stays as it was once the width is known", () => {
    for (const offset of [0, 401, 402, 4880]) {
      expect(rounded(fixed, offset, 402)).toBe(rounded(shipped, offset, 402));
    }
  });

  test("is put right when the pods are installed", () => {
    const patched = addReadiumPods(podfile);
    expect(patched).toContain(`'${screenRounding.shipped}'`);
    expect(patched).toContain(`'${screenRounding.live}'`);
  });
});
