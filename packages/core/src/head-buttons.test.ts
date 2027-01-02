import { describe, expect, it } from "vitest";
import { headButtons } from "./head-buttons.ts";

const book = (formats: string[], copies: boolean[] = []) => ({
  copies: copies.map((lent) => ({ loan: lent ? {} : null })),
  files: formats.map((format) => ({ format })),
});
const reading = (status: string, time: number | null = null) => ({
  status,
  time,
});

describe("headButtons", () => {
  it("starts an unread book at home, and lends it", () => {
    expect(headButtons(book([], [false]), null)).toEqual({
      main: "start",
      second: "lend",
    });
  });
  it("reads an e-book and lends the print copy", () => {
    expect(headButtons(book(["epub"], [false]), reading("read"))).toEqual({
      main: "again",
      second: "lend",
    });
    expect(headButtons(book(["epub"], [false]), null)).toEqual({
      main: "read",
      second: "lend",
    });
  });
  it("offers listening beside reading", () => {
    expect(headButtons(book(["epub", "audio"]), null)).toEqual({
      main: "read",
      second: "listen",
    });
  });
  it("does not offer listening twice", () => {
    expect(
      headButtons(book(["audio", "epub"]), reading("reading", 60)),
    ).toEqual({ main: "listen", second: null });
  });
  it("takes a lent book back", () => {
    const lent = book([], [true]);
    expect(headButtons(lent, null, { hasDueDay: true })).toEqual({
      main: "back",
      second: "moreTime",
    });
    expect(headButtons(lent, null)).toEqual({ main: "back", second: null });
  });
  it("reads the e-book of a book whose copy is lent", () => {
    expect(headButtons(book(["epub"], [true]), null)).toEqual({
      main: "read",
      second: null,
    });
  });
  it("reads a finished book again", () => {
    expect(headButtons(book([]), reading("read"))).toEqual({
      main: "again",
      second: null,
    });
  });
  it("gets a wanted book that is nowhere at home", () => {
    expect(headButtons(book([]), reading("want"))).toEqual({
      main: "get",
      second: null,
    });
  });
  it("starts a book whose e-book does not open here", () => {
    expect(headButtons(book(["epub"]), null, { ebookOpens: false })).toEqual({
      main: "start",
      second: null,
    });
    expect(
      headButtons(book(["epub"]), reading("reading"), { ebookOpens: false }),
    ).toEqual({ main: "log", second: null });
  });
});
