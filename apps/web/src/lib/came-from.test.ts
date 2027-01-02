import { beforeEach, describe, expect, it, vi } from "vitest";
import { forgetWays, recordWay, wayTo } from "./came-from";

const at = (pathname: string, index: number) => ({ pathname, index });

beforeEach(forgetWays);

describe("wayTo", () => {
  it("leads back to the place a book was opened from", () => {
    for (const [from, area] of [
      ["/library", "library"],
      ["/today", "today"],
      ["/journal", "journal"],
      ["/people/returned", "people"],
    ]) {
      recordWay(at(from as string, 3), at("/books/a", 4));
      expect(wayTo("a", 4)).toEqual({ area, path: from, steps: 1 });
    }
  });

  it("still knows the way after a reload", async () => {
    const kept = new Map<string, string>();
    vi.stubGlobal("sessionStorage", {
      getItem: (key: string) => kept.get(key) ?? null,
      setItem: (key: string, value: string) => kept.set(key, value),
      removeItem: (key: string) => kept.delete(key),
    });
    recordWay(at("/today", 0), at("/books/a", 1));
    vi.resetModules();
    const reloaded = await import("./came-from");
    expect(reloaded.wayTo("a", 1)?.area).toBe("today");
    vi.unstubAllGlobals();
  });

  it("knows nothing of a book that was opened directly", () => {
    recordWay(undefined, at("/books/a", 0));
    expect(wayTo("a", 0)).toBeUndefined();
  });

  it("goes back over the books opened from the first one", () => {
    recordWay(at("/today", 0), at("/books/a", 1));
    recordWay(at("/books/a", 1), at("/books/b", 2));
    expect(wayTo("b", 2)).toEqual({ area: "today", path: "/today", steps: 2 });
    recordWay(at("/books/b", 2), at("/books/a", 1));
    expect(wayTo("a", 1)?.steps).toBe(1);
  });

  it("keeps the way of a book that is left for its reader and returned to", () => {
    recordWay(at("/journal", 0), at("/books/a", 1));
    recordWay(at("/read/f", 2), at("/books/a", 1));
    expect(wayTo("a", 1)?.area).toBe("journal");
  });

  it("forgets a way when another place leads to the same step", () => {
    recordWay(at("/library", 0), at("/books/a", 1));
    recordWay(at("/settings", 0), at("/books/a", 1));
    expect(wayTo("a", 1)).toBeUndefined();
  });

  it("does not answer for another book", () => {
    recordWay(at("/library", 0), at("/books/a", 1));
    expect(wayTo("b", 1)).toBeUndefined();
  });
});
