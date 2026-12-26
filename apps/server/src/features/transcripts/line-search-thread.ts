import { extname, join } from "node:path";
import { Worker } from "node:worker_threads";
import { ApiError } from "../../api/errors.ts";
import { inTurn } from "../files/turns.ts";
import type { FoundLine, LineSearch } from "./line-search.ts";

// A search can take over a second on a small server, so it happens in a thread
// with its own connection to the database, one search at a time.

// Beside this module in src, and beside the bundle that holds it in dist.
const workerFile = join(
  import.meta.dirname,
  `line-search-worker${extname(import.meta.filename)}`,
);

/** Kept that long, so that the next key typed does not read the words again. */
const idleMs = 60_000;
const maxSearchMs = 30_000;

type Thread = {
  worker: Worker;
  databaseFile: string;
  job: PromiseWithResolvers<FoundLine[]>;
};

let thread: Thread | undefined;
let exit: Promise<unknown> | undefined;
let idleTimer: NodeJS.Timeout | undefined;
let ends = 0;

function startThread(databaseFile: string) {
  const started: Thread = {
    worker: new Worker(workerFile, { workerData: databaseFile }),
    databaseFile,
    job: Promise.withResolvers(),
  };
  started.worker.on("message", (found: FoundLine[]) =>
    started.job.resolve(found),
  );
  started.worker.on("error", (error) => started.job.reject(error));
  started.worker.on("exit", () => {
    if (thread === started) thread = undefined;
    started.job.reject(new Error("The worker ended without an answer"));
  });
  // After the listeners, which would else hold the process again.
  started.worker.unref();
  return started;
}

function endThread() {
  clearTimeout(idleTimer);
  if (thread) {
    // Those ended before may still be going.
    exit = Promise.all([exit, thread.worker.terminate()]);
    thread = undefined;
  }
  return exit;
}

/**
 * Ends the thread and with it its connection to the database. Searches asked
 * for before fail, so that none of them opens another.
 */
export async function endLineSearch() {
  ends++;
  await endThread();
}

async function search(
  databaseFile: string,
  lines: LineSearch,
  askedAfter: number,
) {
  const ended = () => askedAfter !== ends;
  const stopped = () =>
    new ApiError(503, "internal", "The server is shutting down");

  if (thread && thread.databaseFile !== databaseFile) await endThread();
  if (ended()) throw stopped();
  clearTimeout(idleTimer);
  thread ??= startThread(databaseFile);
  const job = Promise.withResolvers<FoundLine[]>();
  thread.job = job;
  thread.worker.postMessage(lines);
  const timer = setTimeout(
    () => job.reject(new Error("The search took too long")),
    maxSearchMs,
  );
  try {
    const found = await job.promise;
    // An answer that was under way still arrives while the thread is ended.
    if (ended()) throw stopped();
    idleTimer = setTimeout(endThread, idleMs).unref();
    return found;
  } catch (error) {
    // Not awaited: a thread stuck in a query ends only after it.
    void endThread();
    if (ended()) throw stopped();
    console.error("The search of the transcripts failed:", error);
    throw new ApiError(
      500,
      "internal",
      "The transcripts could not be searched",
    );
  } finally {
    clearTimeout(timer);
  }
}

export function findLines(databaseFile: string, lines: LineSearch) {
  const askedAfter = ends;
  return inTurn("lines", () => search(databaseFile, lines, askedAfter));
}
