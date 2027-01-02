import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  decideRows,
  putBackRow,
  readingImportKey,
  storedDraft,
} from "./reading-draft";
import { dropImports } from "./run-store";

beforeEach(() => {
  const items = new Map<string, string>();
  vi.stubGlobal("sessionStorage", {
    getItem: (key: string) => items.get(key) ?? null,
    setItem: (key: string, value: string) => items.set(key, value),
    removeItem: (key: string) => items.delete(key),
  });
  sessionStorage.setItem(readingImportKey, "a");
});

describe("the choices about a reading history", () => {
  it("puts a row back with the answer it had", () => {
    decideRows("a", [[1, "create"]]);
    decideRows("a", [[1, "skip"]]);
    putBackRow("a", 1);
    expect(storedDraft("a").overrides.get(1)).toBe("create");

    decideRows("a", [[2, "skip"]]);
    putBackRow("a", 2);
    expect(storedDraft("a").overrides.has(2)).toBe(false);
  });

  it("are forgotten with the preview when the person signs out", () => {
    decideRows("a", [[1, "create"]]);
    dropImports();
    expect(sessionStorage.getItem(readingImportKey)).toBeNull();
    expect(storedDraft("a").overrides.size).toBe(0);
  });
});
