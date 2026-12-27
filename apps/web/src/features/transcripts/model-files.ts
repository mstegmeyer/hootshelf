const repository = "rjwittams/cohere-transcribe-2-onnx-q4";
const revision = "b9c7d3f8e0432961622014271c96cad6b58dce82";

const modelFiles = [
  {
    name: "encoder-fp16.onnx",
    size: 1_592_185,
    sha256: "31df512d70eb39bea18bed93c7a89ea801c15a19e80e3cd533abb0ba67c19273",
  },
  {
    name: "encoder-fp16.onnx.data",
    size: 1_154_341_376,
    sha256: "5ce8b417f97ebd42b3561730f018d0439e49085958cb28273245898ac4bdb6ac",
  },
  {
    name: "decoder.bin",
    size: 94_486_528,
    sha256: "6ce634db92d23012f2939c3f0562dc20f9d53a7ccd0ae20e9b52fe3c379b74b3",
  },
  {
    name: "decoder.json",
    size: 20_996,
    sha256: "0ff9af4aeb859792cc7b9ffe54492cd5dc101da222f426505c526893928205e1",
  },
  {
    name: "align.onnx",
    size: 15_485,
    sha256: "3b2b50b4af7277007c67d66e0b449f9ee62d48ee5a2781aadd6db4ee1ab14196",
  },
  {
    name: "align.onnx.data",
    size: 19_420_168,
    sha256: "807a8c57460eec3448906bd0e56a4c6304536c7060d30b59a243ceab48494a95",
  },
] as const;

export type ModelFile = (typeof modelFiles)[number]["name"];
type Entry = { name: ModelFile; size: number; sha256: string };

export type StoredFiles = {
  read(name: string): Promise<Uint8Array<ArrayBuffer> | null>;
  write(name: string, data: Uint8Array<ArrayBuffer>): Promise<void>;
  names(): Promise<string[]>;
  remove(name: string): Promise<void>;
};

/** Thrown when a file of the model cannot be had as it should be. */
export class NoModel extends Error {}

/** The model's files by name, from this browser's storage or else from Hugging Face. */
export async function readModel({
  stored,
  fetch,
  onProgress,
  files = modelFiles,
}: {
  stored: StoredFiles;
  fetch: typeof globalThis.fetch;
  onProgress(loaded: number, total: number): void;
  files?: readonly Entry[];
}): Promise<Record<ModelFile, Uint8Array<ArrayBuffer>>> {
  // Before loading, so that an older model's space is free for the new one.
  const wanted = new Set(files.map((file) => file.sha256));
  for (const name of await stored.names()) {
    // Another tab's write holds a lock on its file.
    if (!wanted.has(name)) await stored.remove(name).catch(() => {});
  }

  const total = files.reduce((sum, file) => sum + file.size, 0);
  const model = {} as Record<ModelFile, Uint8Array<ArrayBuffer>>;
  let before = 0;
  for (const file of files) {
    let data = await stored.read(file.sha256);
    if (data?.length !== file.size) {
      data = await download(file, fetch, (loaded) =>
        onProgress(before + loaded, total),
      );
      // Without space the model still works, it only loads again next time.
      await stored.write(file.sha256, data).catch(() => {});
    }
    model[file.name] = data;
    before += file.size;
    onProgress(before, total);
  }
  return model;
}

async function download(
  { name, size, sha256 }: Entry,
  fetch: typeof globalThis.fetch,
  onProgress: (loaded: number) => void,
): Promise<Uint8Array<ArrayBuffer>> {
  const data = new Uint8Array(size);
  let length = 0;
  try {
    const response = await fetch(
      `https://huggingface.co/${repository}/resolve/${revision}/${name}`,
    );
    if (!response.ok || !response.body) {
      throw new Error(`answered ${response.status}`);
    }
    const reader = response.body.getReader();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      // Throws when more comes than the file has.
      data.set(value, length);
      length += value.length;
      onProgress(length);
    }
  } catch (error) {
    throw new NoModel(`${name}: ${error}`);
  }
  if (length !== size) throw new NoModel(`${name}: broke off`);
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", data));
  const hex = Array.from(digest, (b) => b.toString(16).padStart(2, "0"));
  if (hex.join("") !== sha256) throw new NoModel(`${name}: wrong checksum`);
  return data;
}

/** Only workers can do this, so TypeScript's dom library leaves it out. */
type WritableInPlace = FileSystemFileHandle & {
  createSyncAccessHandle(): Promise<{
    truncate(size: number): void;
    write(data: Uint8Array<ArrayBuffer>): number;
    flush(): void;
    close(): void;
  }>;
};

export async function browserFiles(): Promise<StoredFiles> {
  const root = await navigator.storage.getDirectory();
  const folder = await root.getDirectoryHandle("speech-model", {
    create: true,
  });
  return {
    async read(name) {
      try {
        const file = await (await folder.getFileHandle(name)).getFile();
        return new Uint8Array(await file.arrayBuffer());
      } catch {
        return null;
      }
    },
    async write(name, data) {
      const handle = (await folder.getFileHandle(name, {
        create: true,
      })) as WritableInPlace;
      // In place, as Safari never deletes the copy `createWritable` makes. A
      // file left half has the wrong size and is loaded again.
      const access = await handle.createSyncAccessHandle();
      try {
        access.truncate(0);
        access.write(data);
        access.flush();
      } finally {
        access.close();
      }
    },
    async names() {
      // TypeScript's dom library does not know the folder's iteration yet.
      const iterable = folder as typeof folder & {
        keys(): AsyncIterable<string>;
      };
      const names: string[] = [];
      for await (const name of iterable.keys()) names.push(name);
      return names;
    },
    remove: (name) => folder.removeEntry(name),
  };
}
