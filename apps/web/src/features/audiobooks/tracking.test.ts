import { describe, expect, it, vi } from "vitest";
import { ApiError } from "../../lib/api";
import {
  entryIdFor,
  entryKey,
  ignoreUnlessUnauthorized,
  isNewerPlace,
  lookingKey,
  lookingState,
  parseOpenPlayer,
  placeBody,
  positionStateOf,
  pruneEntryKeys,
  seekTimeToMs,
  shouldLogProgress,
  stillLooking,
  syncPositionState,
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

describe("placeBody", () => {
  it("describes the place as a time and a share of the book", () => {
    expect(placeBody(2500, 5000, 7)).toEqual({
      locator: "2500",
      fraction: 0.5,
      reachedAt: 7,
    });
  });

  it("names the place in whole milliseconds", () => {
    expect(placeBody(2500.7, 5000, 7).locator).toBe("2501");
  });

  it("never goes above the whole book", () => {
    expect(placeBody(9000, 5000, 7).fraction).toBe(1);
  });

  it("has no share of a book without length", () => {
    expect(placeBody(0, 0, 7).fraction).toBe(0);
  });
});

describe("isNewerPlace", () => {
  const own = { time: 500, reachedAt: 2000, sent: true, revision: 7 };

  it("goes by the revision, not by the devices' clocks", () => {
    expect(isNewerPlace({ revision: 8, reachedAt: 1000 }, own)).toBe(true);
    expect(isNewerPlace({ revision: 7, reachedAt: 9000 }, own)).toBe(false);
  });

  it("takes the later one when the own place never reached the server", () => {
    const unsent = { ...own, sent: false };
    expect(isNewerPlace({ revision: 8, reachedAt: 1000 }, unsent)).toBe(false);
    expect(isNewerPlace({ revision: 8, reachedAt: 3000 }, unsent)).toBe(true);
  });
});

describe("keys", () => {
  it("name one entry per book and day", () => {
    expect(entryKey("b1", "2026-12-13")).toBe("player.entry.b1.2026-12-13");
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

describe("pruneEntryKeys & entryIdFor", () => {
  it("prunes entry keys older than today while keeping today and other keys", () => {
    const storage = memoryStorage({
      "player.entry.b1.2026-12-11": "old-1",
      "player.entry.b2.2026-12-12": "old-2",
      "player.entry.b1.2026-12-13": "today",
      "player.looking.b1": "r1:read",
      "player.rate": "1.5",
    });

    pruneEntryKeys(storage, "2026-12-13");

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

    const first = entryIdFor(storage, "b1", "2026-12-13", () => "new-id");
    const second = entryIdFor(storage, "b1", "2026-12-13", () => "other-id");

    expect(first).toBe("new-id");
    expect(second).toBe("new-id");
    expect(storage.entries()).toEqual({
      "player.entry.b1.2026-12-13": "new-id",
    });
  });
});

describe("shouldLogProgress", () => {
  it("logs only when reading and the time has moved past zero", () => {
    expect(shouldLogProgress("reading", 60_000, null)).toBe(true);
    expect(shouldLogProgress("reading", 120_000, 60_000)).toBe(true);
    expect(shouldLogProgress("reading", 60_000, 60_000)).toBe(false);
    expect(shouldLogProgress("reading", 0, null)).toBe(false);
    expect(shouldLogProgress(undefined, 60_000, null)).toBe(false);
    expect(shouldLogProgress("read", 60_000, null)).toBe(false);
  });
});

describe("Media Session helpers", () => {
  it("converts seekto seconds to milliseconds", () => {
    expect(seekTimeToMs({ seekTime: 42.5 })).toBe(42_500);
    expect(seekTimeToMs({ seekTime: undefined })).toBe(0);
    expect(seekTimeToMs({ seekTime: -5 })).toBe(0);
    expect(seekTimeToMs({ seekTime: Number.NaN })).toBe(0);
  });

  it("computes clamped position state in seconds and rejects invalid inputs", () => {
    expect(positionStateOf(120_000, 30_500, 1.5)).toEqual({
      duration: 120,
      position: 30.5,
      playbackRate: 1.5,
    });
    expect(positionStateOf(60_000, 90_000, 1)).toEqual({
      duration: 60,
      position: 60,
      playbackRate: 1,
    });
    expect(positionStateOf(0, 0, 1)).toBeNull();
    expect(positionStateOf(Number.NaN, 1000, 1)).toBeNull();
    expect(positionStateOf(60_000, 1000, 0)).toBeNull();
  });

  it("calls setPositionState safely and ignores missing or throwing implementations", () => {
    const setPositionState = vi.fn();
    syncPositionState({ setPositionState }, 100_000, 25_000, 1.25);
    expect(setPositionState).toHaveBeenCalledWith({
      duration: 100,
      position: 25,
      playbackRate: 1.25,
    });

    // Does not throw when mediaSession or setPositionState is absent.
    expect(() =>
      syncPositionState(undefined, 100_000, 25_000, 1),
    ).not.toThrow();
    expect(() =>
      syncPositionState(
        {} as Pick<MediaSession, "setPositionState">,
        100_000,
        25_000,
        1,
      ),
    ).not.toThrow();

    // Swallows errors thrown by setPositionState.
    const failing = vi.fn(() => {
      throw new TypeError("bad state");
    });
    expect(() =>
      syncPositionState({ setPositionState: failing }, 100_000, 25_000, 1),
    ).not.toThrow();
  });
});

describe("parseOpenPlayer", () => {
  const book = {
    id: "b1",
    title: "Two Files",
    authors: ["Ann Author"],
    coverUrl: "/api/v1/books/b1/cover",
  };

  it("reads what was stored", () => {
    expect(parseOpenPlayer(JSON.stringify({ book, fileId: "f1" }))).toEqual({
      book,
      fileId: "f1",
    });
    const coverless = { ...book, coverUrl: null };
    expect(
      parseOpenPlayer(JSON.stringify({ book: coverless, fileId: "f1" })),
    ).toEqual({ book: coverless, fileId: "f1" });
  });

  it("keeps only the known fields", () => {
    const stored = JSON.stringify({
      book: { ...book, extra: 1 },
      fileId: "f1",
    });
    expect(parseOpenPlayer(stored)).toEqual({ book, fileId: "f1" });
  });

  it("rejects a missing or malformed value", () => {
    for (const stored of [
      null,
      "",
      "not json",
      "null",
      "[]",
      '"f1"',
      JSON.stringify({ fileId: "f1" }),
      JSON.stringify({ book, fileId: "" }),
      JSON.stringify({ book, fileId: 7 }),
      JSON.stringify({ book: { ...book, id: 1 }, fileId: "f1" }),
      JSON.stringify({ book: { ...book, title: null }, fileId: "f1" }),
      JSON.stringify({ book: { ...book, authors: "Ann" }, fileId: "f1" }),
      JSON.stringify({ book: { ...book, authors: [1] }, fileId: "f1" }),
      JSON.stringify({ book: { ...book, coverUrl: 3 }, fileId: "f1" }),
    ]) {
      expect(parseOpenPlayer(stored)).toBeNull();
    }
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
