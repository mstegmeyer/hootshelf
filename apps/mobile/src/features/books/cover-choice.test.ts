import { router } from "expo-router";
import { describe, expect, test, vi } from "vitest";
import { callServer, sendFile } from "../server/call.ts";
import { bookTrial, restoreCover, useCoverChoice } from "./cover-choice.ts";

const phone = vi.hoisted(() => ({
  files: new Map<string, number>(),
  reset: () => {},
}));

vi.mock("expo-file-system", () => {
  const path = (parts: (string | { uri: string })[]) =>
    parts.map((part) => (typeof part === "string" ? part : part.uri)).join("/");
  class Entry {
    readonly uri: string;
    constructor(...parts: (string | { uri: string })[]) {
      this.uri = path(parts);
    }
    get exists() {
      return [...phone.files.keys()].some((name) => name.startsWith(this.uri));
    }
    get size() {
      return phone.files.get(this.uri) ?? 0;
    }
    create() {}
    write(bytes: Uint8Array) {
      phone.files.set(this.uri, bytes.length);
    }
    delete() {
      for (const name of phone.files.keys()) {
        if (name.startsWith(this.uri)) phone.files.delete(name);
      }
    }
  }
  return { File: Entry, Directory: Entry, Paths: { cache: "file:///cache" } };
});
vi.mock("expo-router", () => ({ router: { navigate: vi.fn() } }));
vi.mock("react", () => ({ useState: () => [undefined, () => {}] }));
vi.mock("../server/call.ts", () => ({
  callServer: vi.fn(),
  sendFile: vi.fn(),
  Unreachable: class extends Error {},
}));
vi.mock("../session/session.ts", () => ({
  getSession: () => ({ server: "http://shelf", token: "t" }),
  onSessionReset: (listener: () => void) => {
    phone.reset = listener;
  },
}));
vi.mock("../sync/refresh.ts", () => ({ refresh: vi.fn() }));
vi.mock("./thumbnails.ts", () => ({ keepThumbnail: vi.fn() }));

test("puts the kept picture back, or removes when there was none", async () => {
  await restoreCover("1", "file:///kept.jpg");
  expect(sendFile).toHaveBeenLastCalledWith(
    expect.anything(),
    { uri: "file:///kept.jpg" },
    "PUT",
  );
  expect(callServer).not.toHaveBeenCalled();

  await restoreCover("1", null);
  expect(callServer).toHaveBeenCalledTimes(1);
  expect(sendFile).toHaveBeenCalledTimes(1);
});

const book = (v: string) => ({
  coverUrl: `/books/1/cover?v=${v}`,
  thumbnailUrl: `/books/1/cover?size=thumb&v=${v}`,
});
const flush = () => new Promise((resolve) => setTimeout(resolve));
const serve = (status: number) =>
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => ({
      status,
      ok: status === 200,
      arrayBuffer: async () => new ArrayBuffer(3),
    })),
  );
const chosen = { key: "http://a", kind: "found" } as const;

describe("a book's trial", () => {
  test("is the same one while the copy still names the old cover", async () => {
    serve(200);
    vi.mocked(callServer).mockResolvedValue(book("2"));
    const opened = bookTrial("1", book("1"));
    opened.cover.press(chosen);
    await flush();
    expect(bookTrial("1", book("1"))).toBe(opened);
    expect(bookTrial("1", book("2"))).not.toBe(opened);
  });

  test("is the same one while it sends, whatever the copy names", () => {
    serve(200);
    vi.mocked(callServer).mockReturnValue(new Promise(() => {}));
    const opened = bookTrial("2", book("1"));
    opened.cover.press(chosen);
    expect(bookTrial("2", book("9"))).toBe(opened);
  });

  test("never fetches a kept cover again", async () => {
    phone.reset();
    serve(200);
    await bookTrial("3", book("1")).keep();
    phone.reset();
    expect(phone.files.size).toBe(0);
    await bookTrial("3", book("1")).keep();
    serve(200);
    bookTrial("3", book("2"));
    await bookTrial("3", book("1")).keep();
    expect(fetch).not.toHaveBeenCalled();
  });

  test("has no cover to keep when the server misses the file", async () => {
    serve(404);
    expect(await bookTrial("4", book("4")).keep()).toBeNull();
  });

  test("looks again at another device's cover once it has sent", async () => {
    serve(200);
    let answer = (_: unknown) => {};
    vi.mocked(callServer).mockReturnValue(
      new Promise((resolve) => {
        answer = resolve;
      }),
    );
    const opened = bookTrial("5", book("1"));
    opened.cover.press(chosen);
    await flush();
    opened.shows("/books/1/cover?v=theirs");
    expect(opened.cover.current).toBe("current");
    answer(book("2"));
    await flush();
    expect(opened.cover.current).toBeUndefined();
  });
});

test("opens the sheet for a book not added yet once", () => {
  useCoverChoice().choose({ coverPreviewUrl: null, coverUrl: null } as never);
  expect(router.navigate).toHaveBeenCalledWith("/choose-cover");
});
