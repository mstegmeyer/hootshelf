import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "../../lib/api";
import {
  audioFilesOf,
  cancelRememberedUpload,
  ebookFingerprint,
  fingerprint,
  forgetUpload,
  nextPiece,
  UploadStopped,
  uploadEbook,
  uploadStorageKey,
} from "./upload.ts";

function installMemoryStorage() {
  const data = new Map<string, string>();
  const storage: Storage = {
    get length() {
      return data.size;
    },
    clear: () => data.clear(),
    getItem: (key) => data.get(key) ?? null,
    key: (index) => [...data.keys()][index] ?? null,
    removeItem: (key) => {
      data.delete(key);
    },
    setItem: (key, value) => {
      data.set(key, value);
    },
  };
  vi.stubGlobal("localStorage", storage);
  return { storage, data };
}

const jsonResponse = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });

describe("audioFilesOf", () => {
  it("keeps the audio files of a folder under their relative names", () => {
    const files = [
      { name: "cover.jpg", webkitRelativePath: "Book/cover.jpg", size: 10 },
      { name: "01.mp3", webkitRelativePath: "Book/CD1/01.mp3", size: 20 },
    ];
    expect(audioFilesOf(files)).toEqual([{ name: "CD1/01.mp3", index: 1 }]);
  });

  it("uses the plain name for chosen files and sorts by name", () => {
    const files = [
      { name: "10 b.m4a", size: 1 },
      { name: "notes.txt", size: 1 },
      { name: "2 a.MP3", size: 1 },
      { name: "book.m4b", webkitRelativePath: "", size: 1 },
    ];
    expect(audioFilesOf(files)).toEqual([
      { name: "2 a.MP3", index: 2 },
      { name: "10 b.m4a", index: 0 },
      { name: "book.m4b", index: 3 },
    ]);
  });
});

describe("fingerprint", () => {
  const a = { name: "a.mp3", size: 1 };
  const b = { name: "b.mp3", size: 2 };

  it("does not depend on the order", () => {
    expect(fingerprint([a, b])).toBe(fingerprint([b, a]));
  });

  it("changes with a size or a name", () => {
    expect(fingerprint([a, b])).not.toBe(fingerprint([a, { ...b, size: 3 }]));
    expect(fingerprint([a, b])).not.toBe(
      fingerprint([a, { ...b, name: "c.mp3" }]),
    );
  });
});

describe("nextPiece", () => {
  it("starts at the beginning of a new file", () => {
    expect(nextPiece(undefined, 20_000_000)).toEqual({
      offset: 0,
      end: 8_388_608,
    });
  });

  it("continues where the server stopped, up to the end", () => {
    expect(
      nextPiece({ size: 16_777_216, complete: false }, 20_000_000),
    ).toEqual({ offset: 16_777_216, end: 20_000_000 });
  });

  it("has nothing left once the file is complete", () => {
    expect(nextPiece({ size: 20_000_000, complete: true }, 20_000_000)).toBe(
      null,
    );
  });
});

describe("uploadEbook", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("unwraps 507 demo_full immediately without retrying", async () => {
    installMemoryStorage();
    let putCalls = 0;
    const fetchMock = vi.fn(
      async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = typeof input === "string" ? input : input.toString();
        const method =
          init?.method ?? (input instanceof Request ? input.method : "GET");
        if (method === "POST" && url.endsWith("/api/v1/uploads")) {
          return jsonResponse({ id: "u-507" }, 201);
        }
        if (method === "PUT") {
          putCalls++;
          return jsonResponse(
            { error: { code: "demo_full", message: "Demo storage full" } },
            507,
          );
        }
        throw new Error(`Unexpected ${method} ${url}`);
      },
    );
    vi.stubGlobal("fetch", fetchMock);

    const file = new File(["hello"], "book.epub", {
      type: "application/epub+zip",
    });

    await expect(uploadEbook(file)).rejects.toMatchObject({
      status: 507,
      code: "demo_full",
    });
    expect(putCalls).toBe(1);
  });

  it("caps 409 conflict retries with backoff and throws UploadStopped", async () => {
    installMemoryStorage();
    let putCalls = 0;
    const fetchMock = vi.fn(
      async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = typeof input === "string" ? input : input.toString();
        const method =
          init?.method ?? (input instanceof Request ? input.method : "GET");
        if (method === "POST" && url.endsWith("/api/v1/uploads")) {
          return jsonResponse({ id: "u-409" }, 201);
        }
        if (method === "PUT") {
          putCalls++;
          return jsonResponse(
            {
              error: {
                code: "offset_mismatch",
                message: "Conflict",
                size: 0,
              },
            },
            409,
          );
        }
        throw new Error(`Unexpected ${method} ${url}`);
      },
    );
    vi.stubGlobal("fetch", fetchMock);

    const file = new File(["hello"], "book.epub");
    const promise = uploadEbook(file);
    const rejection = expect(promise).rejects.toBeInstanceOf(UploadStopped);

    await vi.runAllTimersAsync();
    await rejection;
    // 1 initial attempt + 5 bounded conflict retries = 6 PUT calls total.
    expect(putCalls).toBe(6);
  });

  it("aborts cleanly during conflict backoff without throwing UploadStopped", async () => {
    installMemoryStorage();
    const controller = new AbortController();
    const fetchMock = vi.fn(
      async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = typeof input === "string" ? input : input.toString();
        const method =
          init?.method ?? (input instanceof Request ? input.method : "GET");
        if (method === "POST" && url.endsWith("/api/v1/uploads")) {
          return jsonResponse({ id: "u-abort" }, 201);
        }
        if (method === "PUT") {
          return jsonResponse(
            {
              error: {
                code: "piece_in_progress",
                message: "Busy",
                size: 0,
              },
            },
            409,
          );
        }
        throw new Error(`Unexpected ${method} ${url}`);
      },
    );
    vi.stubGlobal("fetch", fetchMock);

    const file = new File(["hello"], "book.epub");
    const promise = uploadEbook(file, { signal: controller.signal });
    const caught = promise.catch((error: unknown) => error);

    await vi.advanceTimersByTimeAsync(100);
    controller.abort(new DOMException("Aborted", "AbortError"));
    const error = await caught;

    expect(error).toBeInstanceOf(DOMException);
    expect((error as DOMException).name).toBe("AbortError");
    expect(error).not.toBeInstanceOf(UploadStopped);
    expect(error).not.toBeInstanceOf(ApiError);
  });

  it("keys resume entries per file fingerprint so uploads do not collide", async () => {
    const { data } = installMemoryStorage();
    let seq = 0;
    const fetchMock = vi.fn(
      async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = typeof input === "string" ? input : input.toString();
        const method =
          init?.method ?? (input instanceof Request ? input.method : "GET");
        if (method === "POST" && url.endsWith("/api/v1/uploads")) {
          seq++;
          return jsonResponse({ id: `u-${seq}` }, 201);
        }
        if (method === "PUT") {
          const size = Number(
            new URL(url, "http://localhost").searchParams.get("total"),
          );
          return jsonResponse({ size, complete: true }, 200);
        }
        if (method === "DELETE") {
          return new Response(null, { status: 204 });
        }
        throw new Error(`Unexpected ${method} ${url}`);
      },
    );
    vi.stubGlobal("fetch", fetchMock);

    const fileA = new File(["aaaa"], "a.epub");
    const fileB = new File(["bbbbbb"], "b.epub");
    const printA = ebookFingerprint(fileA);
    const printB = ebookFingerprint(fileB);

    const idA = await uploadEbook(fileA);
    const idB = await uploadEbook(fileB);

    expect(uploadStorageKey(printA)).not.toBe(uploadStorageKey(printB));
    expect(data.has(uploadStorageKey(printA))).toBe(true);
    expect(data.has(uploadStorageKey(printB))).toBe(true);

    forgetUpload(idA);
    expect(data.has(uploadStorageKey(printA))).toBe(false);
    expect(data.has(uploadStorageKey(printB))).toBe(true);

    await cancelRememberedUpload(printB);
    expect(data.has(uploadStorageKey(printB))).toBe(false);
    expect(idB).toBe("u-2");
  });
});
