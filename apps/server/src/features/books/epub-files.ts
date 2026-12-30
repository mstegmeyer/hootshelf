import { extname, join } from "node:path";
import { Worker } from "node:worker_threads";
import type { EpubPlace } from "@hootshelf/core";
import { ApiError, fsErrorCode } from "../../api/errors.ts";
import { inTurn } from "../files/turns.ts";
import { EpubError, type EpubMetadata, type SoughtPlace } from "./epub.ts";
import type { EpubAnswer, EpubJob } from "./epub-worker.ts";

// Unpacking and packing a large EPUB takes seconds and several times its size
// in memory, so it happens in a thread of its own, one file at a time in the
// whole process. Only paths go in, and the file's bytes never come out.

// Beside this module in src, and beside the bundle that holds it in dist.
const workerFile = join(
  import.meta.dirname,
  `epub-worker${extname(import.meta.filename)}`,
);

/** Far more than the largest file needs on a slow device. */
export const maxWorkMs = 10 * 60 * 1000;
/** For KOReader's place: its sync waits, as does all other work on EPUBs. */
export const maxPlaceMs = 30 * 1000;

type Thread = { worker: Worker; job: PromiseWithResolvers<EpubAnswer> };

/**
 * A thread kept for the next file, which many small ones in a row would else
 * spend most of their time on starting. After a large file it ends at once,
 * which frees its memory.
 */
let idle: Thread | undefined;
let idleTimer: NodeJS.Timeout | undefined;
const idleMs = 1000;
const largeBytes = 10 * 1024 * 1024;

function startThread() {
  const thread: Thread = {
    worker: new Worker(workerFile),
    job: Promise.withResolvers(),
  };
  thread.worker.on("message", (answer: EpubAnswer) =>
    thread.job.resolve(answer),
  );
  thread.worker.on("error", (error) => thread.job.reject(error));
  thread.worker.on("exit", () => {
    if (idle === thread) idle = undefined;
    thread.job.reject(new Error("The worker ended without an answer"));
  });
  return thread;
}

function keep(thread: Thread) {
  idle = thread;
  idleTimer = setTimeout(() => {
    idle = undefined;
    void thread.worker.terminate();
  }, idleMs);
}

let working: Thread | undefined;
let stopping = false;

const stopped = () =>
  new ApiError(503, "internal", "The server is shutting down");

/**
 * Fails, in `ms`, the file at work and those in line, for their requests to
 * undo what they began before the server ends.
 */
export function stopEpubWorkIn(ms: number) {
  setTimeout(() => {
    stopping = true;
    working?.job.reject(stopped());
  }, ms).unref();
}

async function work(job: EpubJob) {
  if (stopping) throw stopped();
  clearTimeout(idleTimer);
  const thread = idle ?? startThread();
  idle = undefined;
  working = thread;
  thread.job = Promise.withResolvers();
  thread.worker.postMessage(job);
  const timer = setTimeout(
    () => thread.job.reject(new Error("The worker took too long")),
    job.at === undefined ? maxWorkMs : maxPlaceMs,
  );
  try {
    const answer = await thread.job.promise;
    if ("size" in answer && answer.size < largeBytes) keep(thread);
    else await thread.worker.terminate();
    return answer;
  } catch (error) {
    // Not awaited: a file system that hangs would hold up the files in line.
    void thread.worker.terminate();
    throw error;
  } finally {
    working = undefined;
    clearTimeout(timer);
  }
}

/**
 * Throws `EpubError` for a file that is no usable EPUB, the file system's
 * `ENOENT` for one that is gone, and `internal` when the thread failed (500)
 * or the server is shutting down (503).
 */
async function answerTo(job: EpubJob) {
  let answer: EpubAnswer;
  try {
    answer = await inTurn("epub", () => work(job));
  } catch (error) {
    if (error instanceof ApiError || fsErrorCode(error) === "ENOENT") {
      throw error;
    }
    console.error(`Work on the EPUB ${job.path} failed:`, error);
    throw new ApiError(
      500,
      "internal",
      "The e-book file could not be processed",
    );
  }
  if ("refused" in answer) throw new EpubError(answer.refused);
  return answer;
}

type FileAnswer = Extract<EpubAnswer, { sha256: string }>;

/** The size and hash of the EPUB at `path`, and what it says about the book. */
export async function readEpubFile(path: string) {
  const { size, sha256, epub } = (await answerTo({ path })) as FileAnswer;
  return { size, sha256, epub: epub as EpubMetadata };
}

/**
 * Writes a copy of the EPUB at `path` to `to`, as `writeEpub` does; returns the
 * copy's size and hash. A failure may leave part of it at `to`.
 */
export async function writeEpubFile(
  path: string,
  to: string,
  book: NonNullable<EpubJob["write"]>["book"],
) {
  const { size, sha256 } = (await answerTo({
    path,
    write: { to, book },
  })) as FileAnswer;
  return { size, sha256 };
}

/**
 * KOReader's `progress` that share of the way into the e-book at `path`; a PDF
 * is read here too, off the server's own thread.
 */
export async function koreaderPlaceInFile(path: string, fraction: number) {
  const answer = await answerTo({ path, at: fraction });
  return "place" in answer ? answer.place : null;
}

/** Where the places are in the EPUB at `path`, as `findPlaces` does. */
export async function findEpubPlaces(path: string, find: SoughtPlace[]) {
  const answer = await answerTo({ path, find });
  return "places" in answer ? (answer.places ?? []) : [];
}

/** The places of the EPUB at `path` as `countPlaces` counts them. */
export async function countEpubPlaces(path: string, count: EpubPlace[]) {
  const answer = await answerTo({ path, count });
  return "places" in answer ? (answer.places ?? []) : [];
}
