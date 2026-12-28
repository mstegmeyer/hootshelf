import { describe, expect, it } from "vitest";
import { keyMay } from "./limits.ts";
import type { KeyAccess } from "./service.ts";

const may = (access: KeyAccess, method: string, path: string) =>
  keyMay(access, method, `/api/v1${path}`);

describe("what a key may do", () => {
  it.each([
    "/account",
    "/account/api-keys",
    "/reading/wishlist-link",
    "/reading/wishlist-link/setting",
  ])("refuses everything at %s", (path) => {
    for (const method of ["GET", "HEAD", "POST", "PUT", "PATCH", "DELETE"]) {
      expect(may("read", method, path)).toBe(false);
      expect(may("write", method, path)).toBe(false);
    }
  });

  it("lets a read key only read", () => {
    expect(may("read", "GET", "/books")).toBe(true);
    expect(may("read", "HEAD", "/books")).toBe(true);
    expect(may("read", "GET", "/files/f/transcript")).toBe(true);
    for (const method of ["POST", "PUT", "PATCH", "DELETE", "OPTIONS"]) {
      expect(may("read", method, "/books")).toBe(false);
    }
    expect(may("read", "DELETE", "/reading/books/b/progress/p")).toBe(false);
  });

  it("lets a write key add and change", () => {
    expect(may("write", "POST", "/books")).toBe(true);
    expect(may("write", "PATCH", "/books/b")).toBe(true);
    expect(may("write", "PUT", "/books/b/cover")).toBe(true);
    expect(may("write", "PUT", "/files/f/transcript")).toBe(true);
    expect(may("write", "POST", "/files/f/transcript/lines")).toBe(true);
  });

  it("lets a write key delete only a progress entry", () => {
    expect(may("write", "DELETE", "/reading/books/b/progress/p")).toBe(true);
    for (const path of [
      "/books/b",
      "/files/f",
      "/files/f/transcript",
      "/reading/books/b",
      "/reading/books/b/progress",
      "/reading/books/b/progress/p/more",
      "/session",
    ]) {
      expect(may("write", "DELETE", path)).toBe(false);
    }
  });

  it.each([
    ["POST", "/books/remove"],
    ["POST", "/reading/wishlist-link"],
    ["GET", "/reading/wishlist-link"],
  ])("does not let a write key %s %s", (method, path) => {
    expect(may("write", method, path)).toBe(false);
  });
});
