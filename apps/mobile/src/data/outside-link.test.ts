import { describe, expect, it } from "vitest";
import { outsideLinkHref } from "./outside-link.ts";
import { fileRouteUrl } from "./quick-actions.ts";

describe("outsideLinkHref", () => {
  it.each([
    ["hootshelf:///", "/"],
    ["hootshelf://", "/"],
    ["hootshelf://scan", "/scan"],
    ["hootshelf://reading/books/0f3c-1a", "/books/0f3c-1a"],
    [
      fileRouteUrl("player", { bookId: "b2", fileId: "f2" }),
      "/player?bookId=b2&fileId=f2",
    ],
    [
      fileRouteUrl("read", { bookId: "b3", fileId: "f3" }),
      "/read?bookId=b3&fileId=f3",
    ],
    [
      "hootshelf://connect?server=https%3A%2F%2Fb.org&email=a%2Bb%40c.org",
      "/connect?server=https%3A%2F%2Fb.org&email=a%2Bb%40c.org",
    ],
    [
      "hootshelf://share?url=https%3A%2F%2Fshop.org%2F%3Fa%3D1%26b&title=Dune",
      "/share?url=https%3A%2F%2Fshop.org%2F%3Fa%3D1%26b&title=Dune",
    ],
  ])("opens %s", (url, href) => {
    expect(outsideLinkHref(url)).toBe(href);
  });

  it.each([
    "hootshelf://reset-password?id=1&name=Tim&email=tim%40example.com",
    "hootshelf:///reset-password?id=1",
    "/reset-password?id=1",
    "HOOTSHELF://reset-password",
    "hootshelf://connect/../reset-password?id=1",
    "hootshelf://%72eset-password?id=1",
    "hootshelf://reading/books/%2e%2e%2f%2e%2e%2freset-password",
    "hootshelf://reading",
    "hootshelf://statistics",
    "hootshelf://users",
    "hootshelf://you",
    "hootshelf://you/password",
    "hootshelf://find",
    "hootshelf://find?q=dune",
    "hootshelf://find/books/b1",
    "hootshelf://people",
    "hootshelf://library",
    "hootshelf://journal",
    "hootshelf://account",
    "hootshelf://constructor",
    "https://example.com/scan",
  ])("refuses %s", (url) => {
    expect(outsideLinkHref(url)).toBeNull();
  });

  it("leaves out parameters a route does not expect", () => {
    expect(outsideLinkHref("hootshelf://scan?screen=users")).toBe("/scan");
    expect(
      outsideLinkHref("hootshelf://share?text=Dune&screen=x&params=y"),
    ).toBe("/share?text=Dune");
  });
});
