import { describe, expect, it } from "vitest";
import { finishedFormat, loggedFormat, ownedFormats } from "./read-format.ts";

const none = { copies: [], files: [], borrowed: false };
const page = (automatic: boolean | null) => ({
  page: 10,
  time: null,
  automatic,
});
const time = { page: null, time: 1000, automatic: false };

describe("ownedFormats", () => {
  it("is print for a copy or a borrowed book", () => {
    expect(ownedFormats({ ...none, copies: [1, 2] })).toEqual(["print"]);
    expect(ownedFormats({ ...none, borrowed: true })).toEqual(["print"]);
  });

  it("lists each form once, in reading order", () => {
    expect(
      ownedFormats({
        copies: [1],
        borrowed: true,
        files: [{ format: "audio" }, { format: "pdf" }, { format: "epub" }],
      }),
    ).toEqual(["print", "ebook", "audiobook"]);
  });
});

describe("loggedFormat", () => {
  it("is ebook for an automatic page", () => {
    expect(loggedFormat(page(true))).toBe("ebook");
  });

  it("is null for a page that is not automatic", () => {
    expect(loggedFormat(page(false))).toBeNull();
    expect(loggedFormat(page(null))).toBeNull();
  });

  it("is audiobook for a time", () => {
    expect(loggedFormat(time)).toBe("audiobook");
  });
});

describe("finishedFormat", () => {
  it("prefers the logged format", () => {
    expect(finishedFormat(page(true), ["print"])).toBe("ebook");
  });

  it("is the only owned format when nothing is logged", () => {
    expect(finishedFormat(page(false), ["print"])).toBe("print");
    expect(finishedFormat(null, ["audiobook"])).toBe("audiobook");
  });

  it("is null when nothing is logged and no single format is owned", () => {
    expect(finishedFormat(page(false), ["print", "ebook"])).toBeNull();
    expect(finishedFormat(null, [])).toBeNull();
  });
});
