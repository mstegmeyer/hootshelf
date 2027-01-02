import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { pieceSize } from "./upload";
import {
  cancelUpload,
  dropUploads,
  getUploadRuns,
  giveUploadTo,
  retryUpload,
  settleUpload,
  startUpload,
} from "./upload-runs";

type Call = { method: string; path: string; query: string; body: unknown };
let calls: Call[];
let refuseAttach: boolean;
/** The e-book the book has. */
let bookFile: string | undefined;
/** What the server answers the next piece or attaching with. */
let failing: { method: "PUT" | "POST"; path: RegExp; after: number } | null;
/** What the server says it holds of the upload. */
let held: { name: string; size: number; complete: boolean }[];
/** Holds the pieces back until it is released. */
let pieces: PromiseWithResolvers<void>;

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });

const fetchMock = async (input: RequestInfo | URL, init?: RequestInit) => {
  const url = new URL(String(input), "http://localhost");
  const method = init?.method ?? "GET";
  const path = url.pathname.replace("/api/v1", "");
  const body =
    typeof init?.body === "string" ? JSON.parse(init.body) : undefined;
  calls.push({ method, path, query: url.search, body });
  if (failing?.method === method && failing.path.test(path)) {
    if (failing.after === 0) {
      failing = null;
      return json(503, {
        error: { code: "storage_unavailable", message: "Away" },
      });
    }
    failing.after -= 1;
  }
  if (method === "GET" && path === "/books/b1") {
    return json(200, {
      files: bookFile ? [{ id: bookFile, format: "epub" }] : [],
    });
  }
  if (method === "POST" && path === "/uploads") {
    const number = calls.filter(
      (call) => call.method === "POST" && call.path === "/uploads",
    ).length;
    return json(201, { id: `u${number}` });
  }
  if (method === "PUT") {
    await Promise.race([
      pieces.promise,
      new Promise((_, reject) => {
        init?.signal?.addEventListener("abort", () =>
          reject(init.signal?.reason),
        );
      }),
    ]);
    const total = Number(url.searchParams.get("total"));
    const size = Math.min(
      Number(url.searchParams.get("offset")) + pieceSize,
      total,
    );
    return json(200, { size, complete: size === total });
  }
  if (method === "GET") {
    return json(200, {
      files: held,
      contents: { kind: "ebook", candidate: null },
    });
  }
  if (method === "DELETE") return new Response(null, { status: 204 });
  if (refuseAttach && !body.replace) {
    return json(409, {
      error: { code: "format_exists", message: "Exists", bookId: "b1" },
    });
  }
  return json(201, { id: "b1", files: [{ id: "file-1", format: "epub" }] });
};

beforeEach(() => {
  calls = [];
  refuseAttach = false;
  bookFile = "old";
  failing = null;
  held = [];
  pieces = Promise.withResolvers();
  const data = new Map<string, string>();
  vi.stubGlobal("localStorage", {
    get length() {
      return data.size;
    },
    key: (index: number) => [...data.keys()][index] ?? null,
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => data.set(key, value),
    removeItem: (key: string) => data.delete(key),
  });
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  dropUploads();
  vi.unstubAllGlobals();
});

const book = { id: "b1", title: "Dune" };
const ebook = (name = "Dune.epub") => [new File(["words"], name)];
const start = (name?: string, target = book) =>
  startUpload({ kind: "ebook", files: ebook(name), book: target });
const runOf = (id: string) => getUploadRuns().find((run) => run.id === id);
const sent = (method: string, path?: RegExp) =>
  calls.filter(
    (call) => call.method === method && (!path || path.test(call.path)),
  );
const attached = () => sent("POST", /\/files$/).map((call) => call.body);
const until = (check: () => unknown) => vi.waitFor(check, { timeout: 2000 });

describe("upload runs", () => {
  it("goes on by itself and gives the book the file", async () => {
    const id = start();
    expect(runOf(id)).toMatchObject({ state: "running", bookId: "b1" });
    pieces.resolve();
    await until(() => expect(runOf(id)?.state).toBe("done"));
    expect(attached()).toEqual([{ upload: "u1", replace: false }]);
  });

  it("runs two at a time, the third waits", async () => {
    const ids = ["a.epub", "b.epub", "c.epub"].map((name) => start(name));
    await until(() => expect(sent("PUT")).toHaveLength(2));
    expect(sent("POST", /^\/uploads$/)).toHaveLength(2);
    expect(runOf(ids[2] as string)?.share).toBeNull();
    pieces.resolve();
    await until(() => expect(attached()).toHaveLength(3));
  });

  it("takes the same files for the same book once", () => {
    expect(start()).toBe(start());
    expect(getUploadRuns()).toHaveLength(1);
  });

  it("deletes the upload on the server when it is cancelled", async () => {
    const id = start();
    await until(() => expect(sent("PUT")).toHaveLength(1));
    cancelUpload(id);
    expect(getUploadRuns()).toEqual([]);
    await until(() =>
      expect(sent("DELETE").map((call) => call.path)).toEqual(["/uploads/u1"]),
    );
    expect(attached()).toEqual([]);
  });

  it("never answers the question whether to replace by itself", async () => {
    refuseAttach = true;
    pieces.resolve();
    const id = start();
    await until(() => expect(runOf(id)?.state).toBe("failed"));
    retryUpload(id);
    await until(() => expect(attached()).toHaveLength(2));
    await until(() => expect(runOf(id)?.state).toBe("failed"));
    expect(
      attached().every((body) => !(body as { replace: boolean }).replace),
    ).toBe(true);
    // The upload is kept for the answer.
    expect(sent("DELETE")).toEqual([]);

    giveUploadTo(id, { ...book, replaces: "old" });
    await until(() => expect(runOf(id)?.state).toBe("done"));
    expect(attached().at(-1)).toMatchObject({ replace: true });
  });

  it("waits for its book when it has none, and is given one", async () => {
    pieces.resolve();
    const id = startUpload({ kind: "ebook", files: ebook() });
    await until(() => expect(runOf(id)?.state).toBe("ready"));
    expect(runOf(id)?.staged).toMatchObject({ id: "u1", kind: "ebook" });
    giveUploadTo(id, book);
    await until(() => expect(runOf(id)?.state).toBe("done"));
    expect(attached()).toEqual([{ upload: "u1", replace: false }]);
  });

  it("ends for good when the person signs out", async () => {
    start();
    await until(() => expect(sent("PUT")).toHaveLength(1));
    dropUploads();
    expect(getUploadRuns()).toEqual([]);
    pieces.resolve();
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(attached()).toEqual([]);
    expect(getUploadRuns()).toEqual([]);
  });

  it("goes on from what the server holds when it is tried again", async () => {
    const file = new File([new Uint8Array(pieceSize + 3)], "Dune.epub");
    failing = { method: "PUT", path: /files$/, after: 1 };
    pieces.resolve();
    const id = startUpload({ kind: "ebook", files: [file], book });
    await until(() => expect(runOf(id)?.state).toBe("failed"));
    held = [{ name: "Dune.epub", size: pieceSize, complete: false }];
    calls = [];
    retryUpload(id);
    await until(() => expect(runOf(id)?.state).toBe("done"));
    expect(sent("POST", /^\/uploads$/)).toEqual([]);
    expect(sent("PUT").map((call) => call.query)).toEqual([
      expect.stringContaining(`offset=${pieceSize}`),
    ]);
  });

  it("asks again when the file it was to replace is another by now", async () => {
    pieces.resolve();
    refuseAttach = true;
    failing = { method: "POST", path: /\/files$/, after: 0 };
    const id = startUpload({
      kind: "ebook",
      files: ebook(),
      book: { ...book, replaces: "old" },
    });
    await until(() => expect(runOf(id)?.state).toBe("failed"));
    expect(attached().at(-1)).toMatchObject({ replace: true });
    bookFile = "newer";
    retryUpload(id);
    await until(() => expect(attached()).toHaveLength(2));
    expect(attached().at(-1)).toMatchObject({ replace: false });
    await until(() => expect(runOf(id)?.state).toBe("failed"));
  });

  it("goes when it has arrived, whatever follows fails", async () => {
    pieces.resolve();
    const id = start();
    await until(() => expect(runOf(id)?.state).toBe("done"));
    let refreshed = false;
    await settleUpload(
      id,
      () => Promise.reject(new Error("offline")),
      async () => {
        refreshed = true;
      },
    );
    expect(refreshed).toBe(true);
    expect(runOf(id)).toBeUndefined();
  });
});
