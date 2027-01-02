import { describe, expect, it } from "vitest";
import { bookButtons } from "./book-buttons.ts";

const book = (formats: string[], copies: boolean[] = []) => ({
  copies: copies.map((lent) => ({ loan: lent ? {} : null })),
  files: formats.map((format) => ({ format })),
});
const reading = (status: string, time: number | null = null) => ({
  status,
  time,
});

describe("bookButtons", () => {
  it("starts an unread book at home, and lends it", () => {
    expect(bookButtons(book([], [false]), null)).toEqual({
      main: "start",
      second: "lend",
    });
  });
  it("reads an e-book and lends the print copy", () => {
    expect(bookButtons(book(["epub"], [false]), reading("read"))).toEqual({
      main: "again",
      second: "lend",
    });
    expect(bookButtons(book(["epub"], [false]), null)).toEqual({
      main: "read",
      second: "lend",
    });
  });
  it("offers listening beside reading", () => {
    expect(bookButtons(book(["epub", "audio"]), null)).toEqual({
      main: "read",
      second: "listen",
    });
  });
  it("does not offer listening twice", () => {
    expect(
      bookButtons(book(["audio", "epub"]), reading("reading", 60)),
    ).toEqual({ main: "listen", second: null });
  });
  it("takes a lent book back", () => {
    const lent = book([], [true]);
    expect(bookButtons(lent, null, { hasDueDay: true })).toEqual({
      main: "back",
      second: "moreTime",
    });
    expect(bookButtons(lent, null)).toEqual({ main: "back", second: null });
  });
  it("reads the e-book of a book whose copy is lent", () => {
    expect(bookButtons(book(["epub"], [true]), null)).toEqual({
      main: "read",
      second: null,
    });
  });
  it("reads a finished book again", () => {
    expect(bookButtons(book([]), reading("read"))).toEqual({
      main: "again",
      second: null,
    });
  });
  it("gets a wanted book that is nowhere at home", () => {
    expect(bookButtons(book([]), reading("want"))).toEqual({
      main: "get",
      second: null,
    });
  });
  it("starts a book whose e-book does not open here", () => {
    expect(bookButtons(book(["epub"]), null, { ebookOpens: false })).toEqual({
      main: "start",
      second: null,
    });
    expect(
      bookButtons(book(["epub"]), reading("reading"), { ebookOpens: false }),
    ).toEqual({ main: "log", second: null });
  });
});
