import { mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setImmediate } from "node:timers/promises";
import type { WorkerOptions } from "node:worker_threads";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { systemClock } from "../../clock.ts";
import { getMeta } from "../../db/meta.ts";
import { createTestApp } from "../../test/app.ts";
import { buildEpub, largeEpub } from "../../test/epub.ts";
import { createUploadOf } from "../uploads/service.ts";
import { maxWorkMs, readEpubFile } from "./epub-files.ts";

/** The threads started, and the code they run instead of the worker's. */
const threads = vi.hoisted(() => ({
  started: 0,
  running: 0,
  most: 0,
  code: null as string | null,
}));

vi.mock("node:worker_threads", async (importOriginal) => {
  const actual = await importOriginal<typeof import("node:worker_threads")>();
  class Worker extends actual.Worker {
    constructor(file: string, options?: WorkerOptions) {
      if (threads.code === null) super(file, options);
      else {
        super(threads.code, {
          eval: true,
          resourceLimits: { maxOldGenerationSizeMb: 32 },
        });
      }
      threads.started += 1;
      threads.running += 1;
      threads.most = Math.max(threads.most, threads.running);
      this.on("exit", () => {
        threads.running -= 1;
      });
    }
  }
  return { ...actual, Worker };
});

/** A thread that does `work` when it gets a file. */
const threadThat = (work: string) =>
  `require("node:worker_threads").parentPort.on("message", () => { ${work} })`;

let folder: string;
beforeEach(async () => {
  // A thread kept from the test before ends first.
  await vi.waitFor(() => expect(threads.running).toBe(0), 5000);
  Object.assign(threads, { started: 0, most: 0, code: null });
  folder = mkdtempSync(join(tmpdir(), "hootshelf-epub-"));
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  rmSync(folder, { recursive: true, force: true });
});

function fileWith(name: string, bytes: Uint8Array) {
  const path = join(folder, name);
  writeFileSync(path, bytes);
  return path;
}

it("answers other requests while a large EPUB is stored", async () => {
  const { app, paths, request, setupAdmin } = createTestApp();
  const token = await setupAdmin();
  const upload = await createUploadOf(
    paths,
    systemClock,
    "large.epub",
    largeEpub("Large", 20),
  );

  const start = performance.now();
  let stored = false;
  const store = async () => {
    const body = { title: "Large", upload };
    const res = await request("/api/v1/books", { method: "POST", token, body });
    stored = true;
    return res;
  };
  const storing = store();
  let longest = 0;
  while (!stored) {
    const asked = performance.now();
    expect((await app.request("/api/v1/health")).status).toBe(200);
    await setImmediate();
    longest = Math.max(longest, performance.now() - asked);
  }
  expect((await storing).status).toBe(201);
  // Compared with the whole, so that a slow machine changes nothing: done in
  // the server's own thread, packing the file alone is more than half of it.
  expect(longest).toBeLessThan((performance.now() - start) / 4);
}, 20_000);

describe("the thread for EPUBs", () => {
  it("has one large file in memory at a time", async () => {
    const bytes = largeEpub("Large", 11);
    const paths = ["a.epub", "b.epub"].map((name) => fileWith(name, bytes));
    await Promise.all(paths.map(readEpubFile));
    expect(threads).toMatchObject({ started: 2, most: 1, running: 0 });
  });

  it("is kept for small files that follow one another", async () => {
    const path = fileWith("small.epub", buildEpub({ title: "Small" }));
    await Promise.all([readEpubFile(path), readEpubFile(path)]);
    await readEpubFile(path);
    expect(threads.started).toBe(1);
  });

  it.each([
    ["fails", 'throw new Error("boom")'],
    ["ends", "process.exit(1)"],
    [
      "runs out of memory",
      "const all = []; for (;;) all.push(new Array(1e5).fill(Math.random()))",
    ],
  ])("fails only the file at which it %s", async (_, work) => {
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    const { ebookDir, request, setupAdmin, upload } = createTestApp();
    const token = await setupAdmin();
    const add = async (title: string) => {
      const bytes = buildEpub({ title });
      const id = await upload(token, [{ name: "book.epub", bytes }]);
      const body = { title, upload: id };
      return request("/api/v1/books", { method: "POST", token, body });
    };

    threads.code = threadThat(work);
    const failed = add("First");
    await vi.waitFor(() => expect(threads.started).toBe(1));
    threads.code = null;
    const waiting = add("Second");

    const res = await failed;
    expect(res.status).toBe(500);
    expect((await res.json()).error.code).toBe("internal");
    expect(logged).toHaveBeenCalledOnce();
    expect((await waiting).status).toBe(201);
    expect(readdirSync(ebookDir, { recursive: true }).sort()).toEqual([
      "Unknown author",
      "Unknown author/Second.epub",
    ]);
  });

  it("is given up when it takes too long", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    const path = fileWith("small.epub", buildEpub({ title: "Small" }));
    threads.code = threadThat("for (;;);");
    const stuck = expect(readEpubFile(path)).rejects.toMatchObject({
      status: 500,
    });
    await setImmediate();
    threads.code = null;
    const next = readEpubFile(path);
    vi.advanceTimersByTime(maxWorkMs);
    await stuck;
    expect((await next).epub.title).toBe("Small");
    // Ends the thread that is kept.
    vi.advanceTimersByTime(maxWorkMs);
  });

  it("fails what is left when the server shuts down", async () => {
    const { db, ebookDir, paths, request, setupAdmin, upload } =
      createTestApp();
    const token = await setupAdmin();
    const bytes = buildEpub({ title: "Small" });
    const id = await upload(token, [{ name: "book.epub", bytes }]);
    const body = { title: "Small", upload: id };
    await request("/api/v1/books", { method: "POST", token, body });
    const path = join(ebookDir, "Unknown author/Small.epub");

    // Modules of their own, since a shutdown is for good.
    vi.resetModules();
    const { readEpubFile, stopEpubWorkIn } = await import("./epub-files.ts");
    const { estimateMissingPageCountsOnce } = await import("./page-count.ts");
    threads.code = threadThat("for (;;);");
    const left = Promise.allSettled([
      readEpubFile(path),
      readEpubFile(path),
      estimateMissingPageCountsOnce(db, paths),
    ]);
    stopEpubWorkIn(50);
    const refused = { status: "rejected", reason: { status: 503 } };
    expect(await left).toMatchObject([refused, refused, refused]);
    // So that the next start goes over the books again.
    expect(getMeta(db, "page_counts_estimated")).toBeFalsy();
  });
});
