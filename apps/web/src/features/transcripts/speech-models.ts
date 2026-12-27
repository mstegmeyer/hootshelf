/** The files that `speech-model.ts` works with. */
export type ModelFile =
  | "encoder-fp16.onnx"
  | "encoder-fp16.onnx.data"
  | "decoder.bin"
  | "decoder.json"
  | "align.onnx"
  | "align.onnx.data";

export type SpeechModel = {
  /** Stored with every transcript it makes, so it must not change. */
  name: string;
  /** What it is good for, which the interface has a text for. */
  place: "best" | "small";
  maker: { name: string; url: string };
  /** Who made the browser's version, which is in `repository`. */
  converter: string;
  license: string;
  /** On Hugging Face. */
  repository: string;
  revision: string;
  files: readonly { name: ModelFile; size: number; sha256: string }[];
  languages: readonly string[];
  /** What the graphics chip has to support. */
  gpuFeatures: readonly string[];
  runsOnPhones: boolean;
  /** The most sound it takes at once, in ms. */
  longestStretch: number;
  /** What loads and runs it, see `transcriber.worker.ts`. */
  engine: "transcribe2";
};

const transcribe2 = {
  converter: "Robert Wittams",
  license: "Apache 2.0",
  languages: [
    "ar",
    "de",
    "el",
    "en",
    "es",
    "fr",
    "it",
    "ja",
    "ko",
    "nl",
    "pl",
    "pt",
    "vi",
    "zh",
  ],
  gpuFeatures: ["shader-f16"],
  longestStretch: 35_000,
  engine: "transcribe2",
} as const;

/** The models a transcript can be made with, the best first. */
export const speechModels: readonly SpeechModel[] = [
  {
    ...transcribe2,
    name: "Cohere Transcribe 2.0",
    place: "best",
    maker: {
      name: "Cohere",
      url: "https://huggingface.co/CohereLabs/cohere-transcribe-2.0",
    },
    repository: "rjwittams/cohere-transcribe-2-onnx-q4",
    revision: "b9c7d3f8e0432961622014271c96cad6b58dce82",
    files: [
      {
        name: "encoder-fp16.onnx",
        size: 1_592_185,
        sha256:
          "31df512d70eb39bea18bed93c7a89ea801c15a19e80e3cd533abb0ba67c19273",
      },
      {
        name: "encoder-fp16.onnx.data",
        size: 1_154_341_376,
        sha256:
          "5ce8b417f97ebd42b3561730f018d0439e49085958cb28273245898ac4bdb6ac",
      },
      {
        name: "decoder.bin",
        size: 94_486_528,
        sha256:
          "6ce634db92d23012f2939c3f0562dc20f9d53a7ccd0ae20e9b52fe3c379b74b3",
      },
      {
        name: "decoder.json",
        size: 20_996,
        sha256:
          "0ff9af4aeb859792cc7b9ffe54492cd5dc101da222f426505c526893928205e1",
      },
      {
        name: "align.onnx",
        size: 15_485,
        sha256:
          "3b2b50b4af7277007c67d66e0b449f9ee62d48ee5a2781aadd6db4ee1ab14196",
      },
      {
        name: "align.onnx.data",
        size: 19_420_168,
        sha256:
          "807a8c57460eec3448906bd0e56a4c6304536c7060d30b59a243ceab48494a95",
      },
    ],
    runsOnPhones: false,
  },
  {
    ...transcribe2,
    name: "Cohere Transcribe 2.0 Nano",
    place: "small",
    maker: {
      name: "Cohere",
      url: "https://huggingface.co/CohereLabs/cohere-transcribe-2.0-nano",
    },
    repository: "rjwittams/cohere-transcribe-2-nano-onnx-q4",
    revision: "9cc0018099d977756fb517f2f03c118a7661b661",
    files: [
      {
        name: "encoder-fp16.onnx",
        size: 728_663,
        sha256:
          "6cedf12c12bf5105f14f8ce2c8147cb3b3ea50bd3279c280c15daea279fe8a70",
      },
      {
        name: "encoder-fp16.onnx.data",
        size: 213_176_832,
        sha256:
          "cf98a431871280f6ebd481d92f6f43577186950a5318e548567c0dea9f36152b",
      },
      {
        name: "decoder.bin",
        size: 57_731_072,
        sha256:
          "909d47e667bac64b44c83d1887e96268ba014047ecc380a61a2c54d7bfd9af8e",
      },
      {
        name: "decoder.json",
        size: 10_956,
        sha256:
          "623bc25cd666b8bd020b1b03bbbe975e0f33a4114e2949b163dbd31993d9bc1c",
      },
      {
        name: "align.onnx",
        size: 15_483,
        sha256:
          "2be60a14bd99635ffe2747a1b422b4815611f1b9021bff1f1773c012c11456b6",
      },
      {
        name: "align.onnx.data",
        size: 14_466_240,
        sha256:
          "72c6b215cb68da8d49a6c5446f37ce387f2da3aeb4f30f0546e72d14eba4407a",
      },
    ],
    runsOnPhones: true,
  },
];

export const speechModel = (name: string | null | undefined) =>
  speechModels.find((model) => model.name === name);

export const downloadSize = ({ files }: Pick<SpeechModel, "files">) =>
  files.reduce((sum, file) => sum + file.size, 0);
