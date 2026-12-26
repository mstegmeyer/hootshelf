import { describe, expect, it } from "vitest";
import { speechLanguage, transcribeObstacle } from "./can-transcribe.ts";

type Browser = Parameters<typeof transcribeObstacle>[0];

const gpu = (features: string[]) => ({
  requestAdapter: async () => ({ features: new Set(features) }),
});

const mac =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/27.3 Safari/605.1.15";

const computer: Browser = {
  isSecureContext: true,
  userAgent: mac,
  maxTouchPoints: 0,
  gpu: gpu(["shader-f16"]),
};

describe("transcribeObstacle", () => {
  it.each<[string, Partial<Browser>, string | null]>([
    [
      "plain HTTP, which hides the rest",
      { isSecureContext: false, gpu: undefined },
      "noHttps",
    ],
    [
      "an iPhone",
      { userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X)" },
      "notComputer",
    ],
    [
      "Android",
      { userAgent: "Mozilla/5.0 (Android 16; Mobile; rv:162.0)" },
      "notComputer",
    ],
    ["an iPad, which says it is a Mac", { maxTouchPoints: 5 }, "notComputer"],
    [
      "a Windows laptop with a touch screen",
      {
        userAgent: "Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:162.0)",
        maxTouchPoints: 10,
      },
      null,
    ],
    ["no WebGPU", { gpu: undefined }, "noGraphics"],
    ["no adapter", { gpu: { requestAdapter: async () => null } }, "noGraphics"],
    ["no shader-f16", { gpu: gpu([]) }, "noGraphics"],
    [
      "an adapter request that fails",
      {
        gpu: {
          requestAdapter: async () => {
            throw new Error("lost");
          },
        },
      },
      "noGraphics",
    ],
    ["a computer with everything", {}, null],
  ])("%s", async (_, change, obstacle) => {
    expect(await transcribeObstacle({ ...computer, ...change })).toBe(obstacle);
  });
});

describe("speechLanguage", () => {
  it.each([
    ["de", "de"],
    ["pt-BR", "pt"],
    ["sv", null],
    [null, null],
  ])("%s", (code, language) => {
    expect(speechLanguage(code)).toBe(language);
  });
});
