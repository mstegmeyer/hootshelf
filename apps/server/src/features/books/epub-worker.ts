import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { parentPort } from "node:worker_threads";
import type { EpubPlace } from "@hootshelf/core";
import {
  countPlaces,
  EpubError,
  type EpubMetadata,
  findPlaces,
  readEpub,
  type SoughtPlace,
  writeEpub,
  xpointerAt,
} from "./epub.ts";
import { pdfPageCount } from "./pdf.ts";

// The thread `epub-files.ts` starts: one message in for each file, one out.

export type EpubJob = {
  path: string;
  /** Set to write a copy with this book's details to `to`. */
  write?: { to: string; book: Parameters<typeof writeEpub>[1] };
  /** Set to ask where KOReader is this share of the way into the file. */
  at?: number;
  /** Set to look these places up in the file. */
  find?: SoughtPlace[];
  /** Set to count these places of the file by its text. */
  count?: EpubPlace[];
};

export type EpubAnswer =
  | {
      size: number;
      sha256: string;
      epub: EpubMetadata | null;
      places?: (EpubPlace | null)[];
    }
  | { size: number; place: string | null }
  /** Why the file is no EPUB the library can use. */
  | { refused: string };

const fileOf = (bytes: Uint8Array) => ({
  size: bytes.length,
  sha256: createHash("sha256").update(bytes).digest("hex"),
});

/** KOReader's `progress`: a page of a PDF, an XPointer of an EPUB. */
function koreaderPlace(path: string, bytes: Buffer, fraction: number) {
  if (!path.endsWith(".pdf")) return xpointerAt(bytes, fraction);
  const pages = pdfPageCount(bytes);
  // A position of the other readers is where its page starts.
  return pages
    ? String(Math.min(pages, Math.floor(fraction * pages + 1e-6) + 1))
    : null;
}

function work({ path, write, at, find, count }: EpubJob): EpubAnswer {
  const bytes = readFileSync(path);
  if (at !== undefined) {
    return { size: bytes.length, place: koreaderPlace(path, bytes, at) };
  }
  if (find) {
    return { ...fileOf(bytes), epub: null, places: findPlaces(bytes, find) };
  }
  if (count) {
    return { ...fileOf(bytes), epub: null, places: countPlaces(bytes, count) };
  }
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
    const cover = "epub" in done ? done.epub?.cover : undefined;
    answer(done, cover ? [cover.buffer as ArrayBuffer] : []);
  } catch (error) {
    // Anything else ends the thread, which tells `epub-files.ts`.
    if (!(error instanceof EpubError)) throw error;
    answer({ refused: error.message });
  }
});
