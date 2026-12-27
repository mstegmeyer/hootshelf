import { describe, expect, it } from "vitest";
import { speechLanguage, usableModels } from "./can-transcribe.ts";
import { type SpeechModel, speechModels } from "./speech-models.ts";

type Browser = Parameters<typeof usableModels>[0];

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

const both = ["Cohere Transcribe 2.0", "Cohere Transcribe 2.0 Nano"];
const small = ["Cohere Transcribe 2.0 Nano"];

const namesOf = (usable: Awaited<ReturnType<typeof usableModels>>) =>
  typeof usable === "string" ? usable : usable.map(({ name }) => name);

describe("usableModels", () => {
  it.each<[string, Partial<Browser>, string | string[]]>([
    [
      "plain HTTP, which hides the rest",
      { isSecureContext: false, gpu: undefined },
      "noHttps",
    ],
    [
      "an iPhone",
      { userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X)" },
      small,
    ],
    [
      "Android",
      { userAgent: "Mozilla/5.0 (Android 16; Mobile; rv:162.0)" },
      small,
    ],
    ["an iPad, which says it is a Mac", { maxTouchPoints: 5 }, small],
    [
      "a Windows laptop with a touch screen",
      {
        userAgent: "Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:162.0)",
        maxTouchPoints: 10,
      },
      both,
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
    ["a computer with everything", {}, both],
  ])("%s", async (_, change, usable) => {
    expect(namesOf(await usableModels({ ...computer, ...change }))).toEqual(
      usable,
    );
  });

  it("asks each model what it needs", async () => {
    const [best] = speechModels as [SpeechModel];
    const demanding = { ...best, name: "New", gpuFeatures: ["subgroups"] };
    const models = [demanding, ...speechModels];
    expect(namesOf(await usableModels(computer, models))).toEqual(both);
    expect(
      namesOf(
        await usableModels({ ...computer, gpu: gpu(["subgroups"]) }, models),
      ),
    ).toEqual(["New"]);
  });
});

describe("speechLanguage", () => {
  it.each([
    ["de", "de"],
    ["pt-BR", "pt"],
    ["sv", null],
    [null, null],
  ])("%s", (code, language) => {
    expect(speechLanguage(code, speechModels)).toBe(language);
  });
});
