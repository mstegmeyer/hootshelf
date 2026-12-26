import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "../../lib/api";
import {
  audiobookFingerprint,
  audioFilesOf,
  cancelRememberedUpload,
  ebookFingerprint,
  fingerprint,
  forgetUpload,
  nextPiece,
  UploadStopped,
  uploadAudiobook,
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

  it("keeps the names of several folders, whose tracks may be named alike", () => {
    const files = [
      { name: "01.mp3", webkitRelativePath: "CD 2/01.mp3", size: 1 },
      { name: "01.mp3", webkitRelativePath: "CD 1/01.mp3", size: 1 },
      { name: "02.mp3", webkitRelativePath: "CD 1/02.mp3", size: 1 },
    ];
    expect(audioFilesOf(files)).toEqual([
      { name: "CD 1/01.mp3", index: 1 },
      { name: "CD 1/02.mp3", index: 2 },
      { name: "CD 2/01.mp3", index: 0 },
    ]);
  });

  it("keeps the folder's name when files outside it are chosen with it", () => {
    const files = [
      { name: "01.mp3", webkitRelativePath: "", size: 1 },
      { name: "01.mp3", webkitRelativePath: "CD 1/01.mp3", size: 1 },
    ];
    expect(audioFilesOf(files)).toEqual([
      { name: "01.mp3", index: 0 },
      { name: "CD 1/01.mp3", index: 1 },
    ]);
  });

  it("numbers files whose names are the same", () => {
    const files = [
      { name: "01.mp3", webkitRelativePath: "CD 1/01.mp3", size: 1 },
      { name: "01.mp3", webkitRelativePath: "CD 1/01.mp3", size: 1 },
      { name: "01.mp3", webkitRelativePath: "CD 1/01.mp3", size: 1 },
      { name: "01 (2).mp3", webkitRelativePath: "CD 1/01 (2).mp3", size: 1 },
    ];
    const names = audioFilesOf(files).map(({ name, index }) => [index, name]);
    expect(Object.fromEntries(names)).toEqual({
      0: "01.mp3",
      1: "01 (3).mp3",
      2: "01 (4).mp3",
      3: "01 (2).mp3",
    });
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

  const chosen = (...paths: string[]) =>
    paths.map((path) => ({ name: path, size: 1 }));
  const namesOf = (files: ReturnType<typeof chosen>) =>
    audioFilesOf(files).map(({ name }) => name);

  it("takes the transcripts named like the chosen audio files", () => {
    const files = chosen("01.mp3", "01.vtt", "02.MP3", "02.mp3.VTT");
    expect(namesOf(files)).toEqual([
      "01.mp3",
      "01.vtt",
      "02.MP3",
      "02.mp3.VTT",
    ]);
  });

  it("takes the transcripts of a chosen folder, each beside its audio", () => {
    const files = ["CD1/01.mp3", "CD1/01.vtt", "CD2/01.mp3", "CD2/01.vtt"].map(
      (path) => ({
        name: path.slice(4),
        webkitRelativePath: `Book/${path}`,
        size: 1,
      }),
    );
    expect(audioFilesOf(files)).toEqual([
      { name: "CD1/01.mp3", index: 0 },
      { name: "CD1/01.vtt", index: 1 },
      { name: "CD2/01.mp3", index: 2 },
      { name: "CD2/01.vtt", index: 3 },
    ]);
  });

  it("leaves out a transcript without its audio file", () => {
    const files = chosen("01.mp3", "02.vtt", "CD1/01.vtt", "01.m4a.vtt");
    expect(namesOf(files)).toEqual(["01.mp3"]);
  });

  it("takes no transcript when audio files had to be numbered", () => {
    const files = chosen("01.mp3", "01.mp3", "02.mp3", "01.vtt", "02.vtt");
    expect(namesOf(files)).toEqual(["01 (2).mp3", "01.mp3", "02.mp3"]);
  });

  it("takes nothing from transcripts alone", () => {
    expect(namesOf(chosen("01.vtt", "02.mp3.vtt"))).toEqual([]);
  });
});

describe("audiobookFingerprint", () => {
  it("changes when a transcript is chosen with the audio", () => {
    const audio = { name: "01.mp3", size: 1 };
    expect(audiobookFingerprint([audio, { name: "01.vtt", size: 2 }])).not.toBe(
      audiobookFingerprint([audio]),
    );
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

describe("uploadAudiobook", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("does not count a track as sent when the server holds another in its place", async () => {
    installMemoryStorage();
    const held = new Map<string, number>();
    const fetchMock = vi.fn(
      async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = new URL(String(input), "http://localhost");
        if (init?.method === "POST") return jsonResponse({ id: "u-1" }, 201);
        const path = url.searchParams.get("name")?.replace(/[?:]/g, "_") ?? "";
        const size = held.get(path);
        if (size !== undefined) {
          return jsonResponse(
            { error: { code: "offset_mismatch", message: "Complete", size } },
            409,
          );
        }
        const total = Number(url.searchParams.get("total"));
        held.set(path, total);
        return jsonResponse({ size: total, complete: true });
      },
    );
    vi.stubGlobal("fetch", fetchMock);

    const upload = uploadAudiobook([
      new File(["longer"], "Who:.mp3"),
      new File(["short"], "Who?.mp3"),
    ]);
    const rejection = expect(upload).rejects.toBeInstanceOf(UploadStopped);
    await vi.runAllTimersAsync();
    await rejection;
  });

  it("tells apart on continuing which file the server holds", async () => {
    installMemoryStorage();
    const files = [
      new File(["same"], "Who?.mp3"),
      new File(["size"], "Who_.mp3"),
    ];
    const put: (string | null)[] = [];
    let stops = true;
    const fetchMock = vi.fn(
      async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = new URL(String(input), "http://localhost");
        if (init?.method === "POST") return jsonResponse({ id: "u-1" }, 201);
        if (init?.method === "PUT") {
          if (stops) throw new TypeError("Failed to fetch");
          put.push(url.searchParams.get("name"));
          return jsonResponse({ size: 4, complete: true });
        }
        return jsonResponse({
          id: "u-1",
          files: [
            { name: "Who_.mp3", sentAs: "Who?.mp3", size: 4, complete: true },
          ],
          contents: null,
        });
      },
    );
    vi.stubGlobal("fetch", fetchMock);

    const stopped = expect(uploadAudiobook(files)).rejects.toBeInstanceOf(
      UploadStopped,
    );
    await vi.runAllTimersAsync();
    await stopped;

    stops = false;
    await uploadAudiobook(files);
    expect(put).toEqual(["Who_.mp3"]);
  });

  it("starts over with files of the same name, which it cannot tell apart later", async () => {
    installMemoryStorage();
    const first = new File(["same"], "01.mp3");
    const second = new File(["size"], "01.mp3");
    const uploads = new Map<string, Map<string, string>>();
    let stops = true;
    const fetchMock = vi.fn(
      async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = new URL(String(input), "http://localhost");
        if (init?.method === "POST") {
          const id = `u-${uploads.size + 1}`;
          uploads.set(id, new Map());
          return jsonResponse({ id }, 201);
        }
        const id = url.pathname.match(/u-\d+/)?.[0] ?? "";
        const files = uploads.get(id) ?? new Map<string, string>();
        if (init?.method === "PUT") {
          if (stops && files.size > 0) throw new TypeError("Failed to fetch");
          const text = await (init.body as Blob).text();
          files.set(url.searchParams.get("name") ?? "", text);
          return jsonResponse({ size: text.length, complete: true });
        }
        if (init?.method === "DELETE")
          return new Response(null, { status: 204 });
        return jsonResponse({
          id,
          files: [...files].map(([name, text]) => ({
            name,
            size: text.length,
            complete: true,
          })),
          contents: null,
        });
      },
    );
    vi.stubGlobal("fetch", fetchMock);

    const stopped = expect(
      uploadAudiobook([first, second]),
    ).rejects.toBeInstanceOf(UploadStopped);
    await vi.runAllTimersAsync();
    await stopped;

    stops = false;
    const id = await uploadAudiobook([second, first]);
    expect([...(uploads.get(id)?.values() ?? [])].sort()).toEqual([
      "same",
      "size",
    ]);
  });
});
