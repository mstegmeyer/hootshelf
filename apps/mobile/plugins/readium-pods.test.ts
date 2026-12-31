import { describe, expect, test, vi } from "vitest";
import { addReadiumPods, chapterPolicy, pageDrawn } from "./readium-pods.ts";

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

describe("Going to a place in a file", () => {
  function wait() {
    const frames: (() => void)[] = [];
    const timers: (() => void)[] = [];
    const over = vi.fn();
    new Function(
      "requestAnimationFrame",
      "setTimeout",
      `return (async () => { ${pageDrawn} })()`,
    )(
      (frame: () => void) => frames.push(frame),
      (timer: () => void) => timers.push(timer),
    ).then(over);
    const settled = () => new Promise((resolve) => setTimeout(resolve));
    return {
      over,
      frame: () => {
        for (const frame of frames.splice(0)) frame();
        return settled();
      },
      timeout: () => {
        for (const timer of timers.splice(0)) timer();
        return settled();
      },
    };
  }

  test("waits until the page's first frame is on screen", async () => {
    const { over, frame } = wait();
    await frame();
    expect(over).not.toHaveBeenCalled();
    await frame();
    expect(over).toHaveBeenCalled();
  });

  test("does not wait for ever for a page without frames", async () => {
    const { over, timeout } = wait();
    await timeout();
    expect(over).toHaveBeenCalled();
  });

  test("gets that wait when the pods are installed", () => {
    expect(addReadiumPods(podfile)).toContain(
      `'try? await Task.sleep(seconds: 0.2); _ = try? await webView.callAsyncJavaScript("${pageDrawn}", contentWorld: .page)'`,
    );
  });
});

describe("A book's own files", () => {
  test("bring no script and load nothing from the internet", () => {
    expect(chapterPolicy).toContain("default-src 'none'");
    expect(chapterPolicy).toContain("script-src 'unsafe-eval';");
    expect(chapterPolicy).not.toMatch(/https?:|\*/);
  });

  test("get that policy when the pods are installed", () => {
    const patched = addReadiumPods(podfile);
    expect(patched).toContain(
      `"Content-Security-Policy": "${chapterPolicy.replaceAll("'", "\\'")}",'`,
    );
  });
});
