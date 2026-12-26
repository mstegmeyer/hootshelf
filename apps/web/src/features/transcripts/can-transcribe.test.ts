import { describe, expect, it } from "vitest";
import { speechLanguage, transcribeObstacle } from "./can-transcribe.ts";

type Browser = Parameters<typeof transcribeObstacle>[0];

const userAgent = (brands: string[], mobile = false) => ({
  mobile,
  brands: brands.map((brand) => ({ brand })),
});

const gpu = (features: string[]) => ({
  requestAdapter: async () => ({ features: new Set(features) }),
});

const chrome: Browser = {
  isSecureContext: true,
  userAgentData: userAgent(["Chromium", "Google Chrome"]),
  gpu: gpu(["shader-f16"]),
};

describe("transcribeObstacle", () => {
  it.each<[string, Partial<Browser>, string | null]>([
    [
      "plain HTTP, which hides the rest",
      { isSecureContext: false, userAgentData: undefined, gpu: undefined },
      "noHttps",
    ],
    ["no user agent data", { userAgentData: undefined }, "notChrome"],
    [
      "Edge",
      { userAgentData: userAgent(["Chromium", "Microsoft Edge"]) },
      "notChrome",
    ],
    [
      "Chrome on a phone",
      { userAgentData: userAgent(["Google Chrome"], true) },
      "notChrome",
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
    ["Chrome with everything", {}, null],
  ])("%s", async (_, change, obstacle) => {
    expect(await transcribeObstacle({ ...chrome, ...change })).toBe(obstacle);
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
