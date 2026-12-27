import {
  downloadSize,
  type ModelFile,
  type SpeechModel,
  speechModels,
} from "./speech-models.ts";

export type StoredFiles = {
  read(name: string): Promise<Uint8Array<ArrayBuffer> | null>;
  write(name: string, data: Uint8Array<ArrayBuffer>): Promise<void>;
  names(): Promise<string[]>;
  remove(name: string): Promise<void>;
};

/** Thrown when a file of the model cannot be had as it should be. */
export class NoModel extends Error {}

/** The files of `model` by name, from this browser's storage or else from Hugging Face. */
export async function readModel({
  stored,
  fetch,
  onProgress,
  model,
  models = speechModels,
}: {
  stored: StoredFiles;
  fetch: typeof globalThis.fetch;
  onProgress(loaded: number, total: number): void;
  model: SpeechModel;
  models?: readonly SpeechModel[];
}): Promise<Record<ModelFile, Uint8Array<ArrayBuffer>>> {
  // Before loading, so that the space of a model that is no longer offered is
  // free for this one.
  const wanted = new Set(
    models.flatMap(({ files }) => files.map((file) => file.sha256)),
  );
  for (const name of await stored.names()) {
    // Another tab's write holds a lock on its file.
    if (!wanted.has(name)) await stored.remove(name).catch(() => {});
  }

  const total = downloadSize(model);
  const read = {} as Record<ModelFile, Uint8Array<ArrayBuffer>>;
  let before = 0;
  for (const file of model.files) {
    let data = await stored.read(file.sha256);
    if (data?.length !== file.size) {
      data = await download(model, file, fetch, (loaded) =>
        onProgress(before + loaded, total),
      );
      // Without space the model still works, it only loads again next time.
      await stored.write(file.sha256, data).catch(() => {});
    }
    read[file.name] = data;
    before += file.size;
    onProgress(before, total);
  }
  return read;
}

async function download(
  { repository, revision }: SpeechModel,
  { name, size, sha256 }: SpeechModel["files"][number],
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
