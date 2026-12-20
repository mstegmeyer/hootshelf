import { describe, expect, test } from "vitest";
import {
  pruneReaderEntryKeys,
  readerEntryIdFor,
  readerEntryKey,
  shouldLogPageProgress,
} from "./tracking";

function memoryStorage(initial: Record<string, string> = {}) {
  const map = new Map(Object.entries(initial));
  return {
    get length() {
      return map.size;
    },
    key: (index: number) => Array.from(map.keys())[index] ?? null,
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => {
      map.set(key, value);
    },
    removeItem: (key: string) => {
      map.delete(key);
    },
    keys: () => Array.from(map.keys()),
  };
}

describe("readerEntryIdFor", () => {
  test("reuses the same id within a day and prunes older days without touching player keys", () => {
    const storage = memoryStorage({
      [readerEntryKey("b1", "2026-12-19")]: "old-reader-id",
      "player.entry.b1.2026-12-19": "player-id",
    });
    let next = 0;
    const createId = () => `id-${++next}`;

    const first = readerEntryIdFor(storage, "b1", "2026-12-20", createId);
    const second = readerEntryIdFor(storage, "b1", "2026-12-20", createId);

    expect(first).toBe("id-1");
    expect(second).toBe("id-1");
    expect(storage.getItem(readerEntryKey("b1", "2026-12-19"))).toBeNull();
    expect(storage.getItem("player.entry.b1.2026-12-19")).toBe("player-id");
  });

  test("keeps entries from today or later", () => {
    const storage = memoryStorage({
      [readerEntryKey("b1", "2026-12-20")]: "today",
      [readerEntryKey("b1", "2026-12-21")]: "tomorrow",
    });
    pruneReaderEntryKeys(storage, "2026-12-20");
    expect(storage.keys()).toEqual([
      readerEntryKey("b1", "2026-12-20"),
      readerEntryKey("b1", "2026-12-21"),
    ]);
  });
});

describe("shouldLogPageProgress", () => {
  test("logs only while reading when page is positive and changed", () => {
    expect(shouldLogPageProgress("reading", 5, null)).toBe(true);
    expect(shouldLogPageProgress("reading", 5, 5)).toBe(false);
    expect(shouldLogPageProgress("reading", 6, 5)).toBe(true);
    expect(shouldLogPageProgress("reading", 0, null)).toBe(false);
    expect(shouldLogPageProgress("reading", null, null)).toBe(false);
    expect(shouldLogPageProgress("want", 5, null)).toBe(false);
    expect(shouldLogPageProgress(undefined, 5, null)).toBe(false);
  });
});
