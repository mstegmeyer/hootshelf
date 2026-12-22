import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { parentPort } from "node:worker_threads";
import { EpubError, type EpubMetadata, readEpub, writeEpub } from "./epub.ts";

// The thread `epub-files.ts` starts: one message in for each file, one out.

export type EpubJob = {
  path: string;
  /** Set to write a copy with this book's details to `to`. */
  write?: { to: string; book: Parameters<typeof writeEpub>[1] };
};

export type EpubAnswer =
  | { size: number; sha256: string; epub: EpubMetadata | null }
  /** Why the file is no EPUB the library can use. */
  | { refused: string };

const fileOf = (bytes: Uint8Array) => ({
  size: bytes.length,
  sha256: createHash("sha256").update(bytes).digest("hex"),
});

function work({ path, write }: EpubJob) {
  const bytes = readFileSync(path);
  if (!write) return { ...fileOf(bytes), epub: readEpub(bytes) };
  const written = writeEpub(bytes, write.book);
  // Not before: an empty folder may be removed at any time.
  mkdirSync(dirname(write.to), { recursive: true });
  writeFileSync(write.to, written);
  return { ...fileOf(written), epub: null };
}

const answer = (message: EpubAnswer, moved: ArrayBuffer[] = []) =>
  parentPort?.postMessage(message, moved);

parentPort?.on("message", (job: EpubJob) => {
  try {
    const done = work(job);
    const cover = done.epub?.cover;
    answer(done, cover ? [cover.buffer as ArrayBuffer] : []);
  } catch (error) {
    // Anything else ends the thread, which tells `epub-files.ts`.
    if (!(error instanceof EpubError)) throw error;
    answer({ refused: error.message });
  }
});
