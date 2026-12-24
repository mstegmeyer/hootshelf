import { describe, expect, it } from "vitest";
import { ApiError } from "../../lib/api";
import {
  entryIdFor,
  entryKey,
  ignoreUnlessUnauthorized,
  lookingKey,
  lookingState,
  offersToStart,
  pruneEntryKeys,
  shouldLogProgress,
  stillLooking,
} from "./tracking";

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
    entries: () => Object.fromEntries(data),
  };
}

describe("keys", () => {
  it("name one entry per owner, book and day", () => {
    expect(entryKey("playerEntry", "b1", "2026-12-13")).toBe(
      "player.entry.b1.2026-12-13",
    );
    expect(entryKey("readerEntry", "b1", "2026-12-13")).toBe(
      "reader.entry.b1.2026-12-13",
    );
  });

  it("name the answer per book", () => {
    expect(lookingKey("b1")).toBe("player.looking.b1");
  });
});

describe("stillLooking", () => {
  const current = { id: "r1", status: "read" };

  it("holds for the same read-through in the same state", () => {
    expect(stillLooking(lookingState(current), current)).toBe(true);
  });

  it("ends when the status changed", () => {
    expect(
      stillLooking(lookingState(current), { ...current, status: "reading" }),
    ).toBe(false);
  });

  it("ends when a new read-through began", () => {
    expect(stillLooking(lookingState(current), { ...current, id: "r2" })).toBe(
      false,
    );
  });

  it("holds without a read-through that was stored as none", () => {
    expect(stillLooking(lookingState(null), null)).toBe(true);
    expect(stillLooking(lookingState(null), current)).toBe(false);
  });

  it("does not hold before anything was answered", () => {
    expect(stillLooking(null, null)).toBe(false);
    expect(stillLooking(null, current)).toBe(false);
  });
});

describe("offersToStart", () => {
  const readThrough = (status: string) => ({ id: "r1", status });

  it("offers it for a book without a read-through or on the list", () => {
    expect(offersToStart(null, null)).toBe(true);
    expect(offersToStart(readThrough("want"), null)).toBe(true);
  });

  it("offers nothing for a book read, being read or abandoned", () => {
    for (const status of ["reading", "read", "abandoned"]) {
      expect(offersToStart(readThrough(status), null)).toBe(false);
    }
  });

  it("offers nothing while only looking", () => {
    expect(offersToStart(null, lookingState(null))).toBe(false);
    const want = readThrough("want");
    expect(offersToStart(want, lookingState(want))).toBe(false);
    expect(offersToStart(want, lookingState(null))).toBe(true);
  });
});

describe("pruneEntryKeys & entryIdFor", () => {
  it("prunes entry keys older than today while keeping today and other keys", () => {
    const storage = memoryStorage({
      "player.entry.b1.2026-12-11": "old-1",
      "player.entry.b2.2026-12-12": "old-2",
      "player.entry.b1.2026-12-13": "today",
      "player.looking.b1": "r1:read",
      "player.rate": "1.5",
    });

    pruneEntryKeys(storage, "playerEntry", "2026-12-13");

    expect(storage.entries()).toEqual({
      "player.entry.b1.2026-12-13": "today",
      "player.looking.b1": "r1:read",
      "player.rate": "1.5",
    });
  });

  it("reuses today's entry id and prunes stale days", () => {
    const storage = memoryStorage({
      "player.entry.b1.2026-12-12": "yesterday",
    });

    const first = entryIdFor(
      storage,
      "playerEntry",
      "b1",
      "2026-12-13",
      () => "new-id",
    );
    const second = entryIdFor(
      storage,
      "playerEntry",
      "b1",
      "2026-12-13",
      () => "other-id",
    );

    expect(first).toBe("new-id");
    expect(second).toBe("new-id");
    expect(storage.entries()).toEqual({
      "player.entry.b1.2026-12-13": "new-id",
    });
  });

  it("keeps the ids of the other owner", () => {
    const storage = memoryStorage({
      "reader.entry.b1.2026-12-12": "old-reader-id",
      "player.entry.b1.2026-12-12": "player-id",
    });

    const id = entryIdFor(
      storage,
      "readerEntry",
      "b1",
      "2026-12-13",
      () => "new-id",
    );

    expect(id).toBe("new-id");
    expect(storage.entries()).toEqual({
      "player.entry.b1.2026-12-12": "player-id",
      "reader.entry.b1.2026-12-13": "new-id",
    });
  });

  it("keeps entries from today or later", () => {
    const entries = {
      "reader.entry.b1.2026-12-13": "today",
      "reader.entry.b1.2026-12-14": "tomorrow",
    };
    const storage = memoryStorage(entries);

    pruneEntryKeys(storage, "readerEntry", "2026-12-13");

    expect(storage.entries()).toEqual(entries);
  });
});

describe("shouldLogProgress", () => {
  it("logs only when reading and what was reached has moved past zero", () => {
    expect(shouldLogProgress("reading", 60_000, null)).toBe(true);
    expect(shouldLogProgress("reading", 120_000, 60_000)).toBe(true);
    expect(shouldLogProgress("reading", 60_000, 60_000)).toBe(false);
    expect(shouldLogProgress("reading", 0, null)).toBe(false);
    expect(shouldLogProgress("reading", null, null)).toBe(false);
    expect(shouldLogProgress(undefined, 60_000, null)).toBe(false);
    expect(shouldLogProgress("read", 60_000, null)).toBe(false);
  });
});

describe("ignoreUnlessUnauthorized", () => {
  it("rethrows 401 unauthorized ApiErrors", () => {
    const error = new ApiError(401, "unauthorized", "Not signed in");
    expect(() => ignoreUnlessUnauthorized(error)).toThrow(error);
  });

  it("ignores other API errors and network failures", () => {
    for (const error of [
      new ApiError(401, "invalid_credentials", "Wrong password"),
      new ApiError(403, "forbidden", "Forbidden"),
      new ApiError(404, "not_found", "Missing"),
      new ApiError(409, "conflict", "Changed"),
      new ApiError(500, "internal", "Boom"),
      new TypeError("Failed to fetch"),
      "offline",
      null,
    ]) {
      expect(() => ignoreUnlessUnauthorized(error)).not.toThrow();
    }
  });
});
