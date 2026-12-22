import { describe, expect, it } from "vitest";
import { clearUserStorage } from "./storage";

function memoryStorage(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial));
  return {
    get length() {
      return data.size;
    },
    key: (index: number) => [...data.keys()][index] ?? null,
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => {
      data.set(key, value);
    },
    removeItem: (key: string) => {
      data.delete(key);
    },
    keys: () => [...data.keys()].sort(),
  };
}

describe("clearUserStorage", () => {
  it("removes user-specific keys and preserves device preferences", () => {
    const storage = memoryStorage({
      "player.entry.b1.2026-12-13": "e1",
      "player.looking.b2": "r1:read",
      "reader.entry.b1.2026-12-13": "e2",
      "player.open": '{"book":{"id":"b1"},"fileId":"f1"}',
      "uploads.upload": '{"id":"u0"}',
      "uploads.upload.1234abcd": '{"id":"u1","fingerprint":"a.epub\\t10"}',
      "books.lastLocation": "loc-1",
      "library.gettingStarted": '{"hidden":true}',
      "player.rate": "1.25",
      "library.view": "list",
      i18nextLng: "de",
    });

    clearUserStorage(storage);

    expect(storage.keys()).toEqual([
      "i18nextLng",
      "library.view",
      "player.rate",
    ]);
  });
});
