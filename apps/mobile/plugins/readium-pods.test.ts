import { describe, expect, test } from "vitest";
import { addReadiumPods } from "./readium-pods.ts";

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
