import { parentPort, workerData } from "node:worker_threads";
import Database from "better-sqlite3";
import { createLineSearch, type LineSearch } from "./line-search.ts";

// The thread `line-search-thread.ts` starts: one message in for each search,
// one out. A failed search ends it.

const search = createLineSearch(
  new Database(workerData as string, { readonly: true }),
);

parentPort?.on("message", (asked: LineSearch) =>
  parentPort?.postMessage(search(asked)),
);
