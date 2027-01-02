import { describe, expect, it } from "vitest";
import { mainAction } from "./main-action.ts";

const book = (formats: string[], copies = 0, borrowedFrom?: string) => ({
  copies: Array.from({ length: copies }),
  files: formats.map((format) => ({ format })),
  borrowedFrom,
});
const reading = (time: number | null = null) => ({
  status: "reading" as const,
  time,
});

describe("mainAction", () => {
  it("listens to a book last read by ear", () => {
    expect(mainAction(book(["audio"]), reading(60))).toBe("listen");
    expect(mainAction(book(["audio", "epub"]), reading(60))).toBe("listen");
  });
  it("listens to an audiobook that is all there is", () => {
    expect(mainAction(book(["audio"]), reading())).toBe("listen");
    expect(mainAction(book(["audio"]), null)).toBe("listen");
  });
  it("reads the e-book", () => {
    expect(mainAction(book(["epub"]), reading())).toBe("read");
    expect(mainAction(book(["epub", "audio"]), null)).toBe("read");
    expect(mainAction(book(["pdf"], 1), null)).toBe("read");
  });
  it("logs pages of a book read in print", () => {
    expect(mainAction(book([], 1), reading())).toBe("log");
    expect(mainAction(book(["audio"], 1), reading())).toBe("log");
    expect(mainAction(book([]), reading())).toBe("log");
  });
  it("starts what is not being read", () => {
    expect(mainAction(book([], 1), null)).toBe("start");
    expect(mainAction(book(["audio"], 1), { status: "want", time: null })).toBe(
      "start",
    );
    expect(mainAction(book([], 0, "Lena"), null)).toBe("start");
  });
  it("gets what is nowhere at home", () => {
    expect(mainAction(book([]), null)).toBe("get");
    expect(mainAction(book([]), { status: "want", time: null })).toBe("get");
  });
});
