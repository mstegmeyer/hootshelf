// What Earshot's src/asr.ts does (see earshot/README.md), for one way only:
// WebGPU, the fp16 encoder, the own decoder and a known language.

import wasm from "onnxruntime-web/ort-wasm-simd-threaded.asyncify.wasm?url";
import * as ort from "onnxruntime-web/webgpu";
import { alignmentTargets, CtcTokenizer, timeWords } from "./earshot/align.ts";
import ctcTokenizerFile from "./earshot/ctc_tokenizer.json?url";
import { logMel } from "./earshot/features.ts";
import { GpuDecoder } from "./earshot/gpu_decoder.ts";
import { guardedChunk, TRIM_BAR, trimTail } from "./earshot/guard.ts";
import melFile from "./earshot/mel_filters.bin?url";
import { installPassMerge, skipClears } from "./earshot/pass_merge.ts";
import tokenizerFile from "./earshot/tokenizer.json?url";
import { Tokenizer } from "./earshot/tokenizer.ts";
import type { TranscriberResult } from "./earshot/types.ts";
import { spaceBetween, withUntimed } from "./lines-of-words.ts";
import { browserFiles, readModel } from "./model-files.ts";
import type { SpeechModel } from "./speech-models.ts";

/** A word with its time inside the samples, in ms. */
export type Word = { start: number; end: number; text: string };
export type Hear = (samples: Float32Array) => Promise<Word[]>;

const decoderStart = 13_764;
const endOfText = 3;
const maxTokens = 512;
/**
 * So many are decoded before they are read back. Each reading makes Firefox
 * wait; Earshot's own 8 are no faster elsewhere.
 */
const tokensAtOnce = 64;
/** Two of the features' frames, the fewest they can be made from. */
const fewestSamples = 320;
const encoderOutputs = ["cross_k", "cross_v", "h_ts", "h_wb"];

export async function loadSpeechModel({
  model,
  language,
  onLost,
  onProgress,
}: {
  model: SpeechModel;
  language: string;
  /** The browser took the graphics chip away; what runs may never end. */
  onLost(reason: Error): void;
  onProgress(loaded: number, total: number): void;
}): Promise<Hear> {
  ort.env.wasm.wasmPaths = { wasm: new URL(wasm, self.location.href).href };
  // Has to be in place before ONNX Runtime creates its device.
  installPassMerge();
  const [tokenizer, ctcTokenizer, mel] = await Promise.all([
    Tokenizer.load(tokenizerFile),
    CtcTokenizer.load(ctcTokenizerFile),
    fetch(melFile)
      .then((response) => response.arrayBuffer())
      .then((data) => new Float32Array(data)),
  ]);
  const { encoder, decoder, align } = await createSessions(
    model,
    onLost,
    onProgress,
  );
  const prompt = [
    decoderStart,
    ...[
      "<|startofcontext|>",
      "<|startoftranscript|>",
      "<|pnc|>",
      "<|verbatim|>",
      `<|${language}|>`,
    ].map((token) => tokenizer.id(token)),
  ];

  async function alignWords(
    text: string,
    tokens: number[],
    frames: number,
    { h_ts, h_wb, features }: Record<string, ort.Tensor>,
  ) {
    const targets = alignmentTargets(
      text,
      tokens,
      language,
      tokenizer,
      ctcTokenizer,
    );
    if (!targets.labels.length) return { words: [], error: null };
    targets.words = withUntimed(targets.words, spaceBetween(language));
    const labels = new ort.Tensor(
      "int64",
      BigInt64Array.from(targets.labels, BigInt),
      [targets.labels.length],
    );
    const outputs = (await align.run({
      h_ts: h_ts as ort.Tensor,
      h_wb: h_wb as ort.Tensor,
      features: features as ort.Tensor,
      labels,
    })) as Record<string, ort.Tensor>;
    try {
      const ctc = (await outputs.ctc?.getData()) as Float32Array;
      const boundary = (await outputs.boundary?.getData()) as Float32Array;
      // The first head has one step for eight of the features' frames.
      return timeWords(targets, ctc, Math.ceil(frames / 8), boundary, frames);
    } finally {
      labels.dispose();
      for (const tensor of Object.values(outputs)) tensor.dispose();
    }
  }

  async function transcribe(samples: Float32Array): Promise<TranscriberResult> {
    const { data, frames } = logMel(samples, mel);
    const features = new ort.Tensor("float32", data, [1, frames, 128]);
    let outputs: Record<string, ort.Tensor> = {};
    try {
      outputs = (await skipClears(() =>
        encoder.run({ features }, encoderOutputs),
      )) as Record<string, ort.Tensor>;
      const { cross_k, cross_v, h_ts, h_wb } = outputs as Record<
        "cross_k" | "cross_v" | "h_ts" | "h_wb",
        ort.Tensor
      >;
      decoder.setCross(
        cross_k.gpuBuffer as GPUBuffer,
        cross_v.gpuBuffer as GPUBuffer,
        cross_k.dims[2] as number,
      );
      const tokens = await decoder.decode(prompt, {
        eos: endOfText,
        maxLength: maxTokens,
      });
      const { looped } = decoder;
      const capped =
        !looped &&
        prompt.length + tokens.length >= Math.min(maxTokens, decoder.maxp) - 1;
      if (capped) trimTail(tokens, TRIM_BAR);
      const text = tokenizer.decode(tokens).trim();
      const { words, error } = await alignWords(text, tokens, frames, {
        h_ts,
        h_wb,
        features,
      });
      return {
        text,
        tokens,
        words,
        alignmentError: error,
        capped,
        looped,
        timing: { features: 0, encoder: 0, decoder: 0, tokens: tokens.length },
      };
    } finally {
      features.dispose();
      for (const tensor of Object.values(outputs)) tensor.dispose();
    }
  }

  return async (samples) => {
    if (samples.length < fewestSamples) return [];
    const { words = [], alignmentError } = await guardedChunk(
      transcribe,
      samples,
      { language, timestamps: true },
    );
    if (!words.length && alignmentError) {
      console.warn(`No times for the words: ${alignmentError}`);
    }
    return words.map(({ start, end, text }) => ({
      start: Math.round(start * 1000),
      end: Math.round(end * 1000),
      text,
    }));
  };
}

/** Apart from the rest, so that nothing that stays holds the downloaded bytes. */
async function createSessions(
  model: SpeechModel,
  onLost: (reason: Error) => void,
  onProgress: (loaded: number, total: number) => void,
) {
  const files = await readModel({
    stored: await browserFiles(),
    fetch,
    onProgress,
    model,
  });
  const session = (
    name: "encoder-fp16.onnx" | "align.onnx",
    outputs: string[],
  ) =>
    ort.InferenceSession.create(files[name], {
      executionProviders: ["webgpu"],
      externalData: [{ path: `${name}.data`, data: files[`${name}.data`] }],
      graphOptimizationLevel: "all",
      // Errors only: the graphs carry harmless warnings.
      logSeverityLevel: 3,
      preferredOutputLocation: Object.fromEntries(
        outputs.map((output) => [output, "gpu-buffer" as const]),
      ),
    });

  // One after the other: two WebGPU sessions made at once fail.
  const encoder = await session("encoder-fp16.onnx", encoderOutputs);
  const device = await ort.env.webgpu.device;
  void device.lost.then(({ message }) =>
    onLost(new Error(`The graphics chip is gone: ${message}`)),
  );
  const weights = files["decoder.bin"].buffer;
  const decoder = await GpuDecoder.create(
    device,
    JSON.parse(new TextDecoder().decode(files["decoder.json"])),
    weights,
    maxTokens,
  );
  decoder.batch = tokensAtOnce;
  // The decoder's own functions keep hold of the buffer, so it is emptied.
  weights.transfer(0);
  const align = await session("align.onnx", []);
  return { encoder, decoder, align };
}
