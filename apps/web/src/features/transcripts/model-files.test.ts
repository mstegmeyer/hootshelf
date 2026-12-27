import { createHash } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  browserFiles,
  NoModel,
  readModel,
  type StoredFiles,
} from "./model-files.ts";
import { type SpeechModel, speechModels } from "./speech-models.ts";

const bytes = (text: string) => new TextEncoder().encode(text);

const pretend = (name: "decoder.bin" | "decoder.json", content: string) => ({
  name,
  content,
  size: content.length,
  sha256: createHash("sha256").update(content).digest("hex"),
});
const first = pretend("decoder.bin", "weights");
const second = pretend("decoder.json", "{}");
const files = [first, second];
const model = { ...speechModels[0], name: "First", files } as SpeechModel;
const otherFile = pretend("decoder.bin", "small weights");
const other = {
  ...model,
  name: "Other",
  repository: "someone/other",
  revision: "abc",
  files: [otherFile],
};

function pretendStorage(entries: [string, string][] = []) {
  const map = new Map(entries.map(([name, text]) => [name, bytes(text)]));
  const stored: StoredFiles = {
    read: async (name) => map.get(name) ?? null,
    write: async (name, data) => void map.set(name, data),
    names: async () => [...map.keys()],
    remove: async (name) => void map.delete(name),
  };
  return { map, stored };
}

/** Serves each file's content, or what `answers` says for its name. */
function pretendNetwork(answers: Record<string, () => Response> = {}) {
  const asked: string[] = [];
  const fetch = async (input: RequestInfo | URL) => {
    const url = String(input);
    asked.push(url);
    const served = url.includes(other.repository) ? other.files : files;
    const file = served.find((f) => url.endsWith(`/${f.name}`));
    if (!file) return new Response(null, { status: 404 });
    return answers[file.name]?.() ?? new Response(file.content);
  };
  return { asked, fetch };
}

function load(
  stored: StoredFiles,
  fetch: typeof globalThis.fetch,
  onProgress: (loaded: number, total: number) => void = () => {},
) {
  return readModel({ stored, fetch, onProgress, model, models: [model] });
}

const texts = (model: Record<string, Uint8Array>) =>
  Object.fromEntries(
    Object.entries(model).map(([name, data]) => [
      name,
      new TextDecoder().decode(data),
    ]),
  );
const whole = { "decoder.bin": "weights", "decoder.json": "{}" };

describe("readModel", () => {
  it("loads what is not stored and stores it", async () => {
    const { map, stored } = pretendStorage();
    const { asked, fetch } = pretendNetwork();
    expect(texts(await load(stored, fetch))).toEqual(whole);
    expect(asked[0]).toBe(
      "https://huggingface.co/rjwittams/cohere-transcribe-2-onnx-q4/resolve/b9c7d3f8e0432961622014271c96cad6b58dce82/decoder.bin",
    );
    expect([...map.keys()]).toEqual([first.sha256, second.sha256]);
  });

  it("asks the network for nothing when all is stored", async () => {
    const { stored } = pretendStorage(files.map((f) => [f.sha256, f.content]));
    const { asked, fetch } = pretendNetwork();
    expect(texts(await load(stored, fetch))).toEqual(whole);
    expect(asked).toEqual([]);
  });

  it("loads a stored file of the wrong size again", async () => {
    const { map, stored } = pretendStorage([[first.sha256, "wei"]]);
    const { fetch } = pretendNetwork();
    expect(texts(await load(stored, fetch))).toEqual(whole);
    expect(map.get(first.sha256)).toEqual(bytes("weights"));
  });

  it.each([
    ["with another checksum", () => new Response("WEIGHTS")],
    ["that breaks off", () => new Response("weig")],
    ["that is too long", () => new Response("weights and more")],
    ["that is not there", () => new Response("weights", { status: 503 })],
    [
      "whose connection drops",
      () =>
        new Response(
          new ReadableStream({
            pull: (stream) => stream.error(new TypeError("network error")),
          }),
        ),
    ],
  ])("refuses a file %s", async (_, answer) => {
    const { map, stored } = pretendStorage();
    const { fetch } = pretendNetwork({ "decoder.bin": answer });
    await expect(load(stored, fetch)).rejects.toThrow(NoModel);
    expect([...map.keys()]).toEqual([]);
  });

  it("refuses when there is no network", async () => {
    const { stored } = pretendStorage();
    await expect(
      load(stored, async () => {
        throw new TypeError("Failed to fetch");
      }),
    ).rejects.toThrow(NoModel);
  });

  it("goes on when it cannot store", async () => {
    const { stored } = pretendStorage();
    stored.write = async () => {
      throw new DOMException("full", "QuotaExceededError");
    };
    const { fetch } = pretendNetwork();
    expect(texts(await load(stored, fetch))).toEqual(whole);
  });

  it("keeps the files of every model that is offered", async () => {
    const { map, stored } = pretendStorage([["0ld", "old weights"]]);
    const { asked, fetch } = pretendNetwork();
    const models = [model, other];
    const read = (model: SpeechModel) =>
      readModel({ stored, fetch, onProgress: () => {}, model, models });
    await read(model);
    expect(texts(await read(other))).toEqual({
      "decoder.bin": "small weights",
    });
    expect(asked.at(-1)).toBe(
      "https://huggingface.co/someone/other/resolve/abc/decoder.bin",
    );
    expect(texts(await read(model))).toEqual(whole);
    expect(asked).toHaveLength(3);
    expect([...map.keys()]).toEqual([
      first.sha256,
      second.sha256,
      otherFile.sha256,
    ]);
  });

  it("deletes files of a model that is no longer offered", async () => {
    const { map, stored } = pretendStorage([
      ["0ld", "old weights"],
      [first.sha256, first.content],
    ]);
    const { fetch } = pretendNetwork();
    await load(stored, fetch);
    expect([...map.keys()]).toEqual([first.sha256, second.sha256]);
  });

  it("counts progress over all files, stored ones too", async () => {
    const { stored } = pretendStorage([[first.sha256, first.content]]);
    const { fetch } = pretendNetwork();
    const progress: [number, number][] = [];
    await load(stored, fetch, (loaded, total) =>
      progress.push([loaded, total]),
    );
    expect(progress[0]).toEqual([7, 9]);
    expect(progress.at(-1)).toEqual([9, 9]);
  });
});

describe("browserFiles", () => {
  afterEach(() => vi.unstubAllGlobals());

  /** A browser's storage that has one file and can only write it in place. */
  function pretendBrowser(content: string) {
    const file = { data: bytes(content), isOpen: false };
    const handle = {
      createSyncAccessHandle: async () => {
        file.isOpen = true;
        return {
          truncate: (size: number) => {
            file.data = file.data.slice(0, size);
          },
          write: (data: Uint8Array<ArrayBuffer>) => {
            const rest = file.data.slice(data.length);
            file.data = new Uint8Array([...data, ...rest]);
          },
          flush: () => {},
          close: () => {
            file.isOpen = false;
          },
        };
      },
    };
    const folder = { getFileHandle: async () => handle };
    const root = { getDirectoryHandle: async () => folder };
    vi.stubGlobal("navigator", { storage: { getDirectory: async () => root } });
    return { file, handle };
  }

  it("replaces a file in place", async () => {
    const { file } = pretendBrowser("older and longer");
    await (await browserFiles()).write("name", bytes("weights"));
    expect(file).toEqual({ data: bytes("weights"), isOpen: false });
  });

  it("lets go of a file that it cannot write", async () => {
    const { file, handle } = pretendBrowser("");
    const open = handle.createSyncAccessHandle;
    handle.createSyncAccessHandle = async () => ({
      ...(await open()),
      write: () => {
        throw new DOMException("full", "QuotaExceededError");
      },
    });
    const stored = await browserFiles();
    await expect(stored.write("name", bytes("weights"))).rejects.toThrow(
      "full",
    );
    expect(file.isOpen).toBe(false);
  });
});
