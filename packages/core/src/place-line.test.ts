import { describe, expect, it } from "vitest";
import { addOptions, placeLine } from "./place-line.ts";

const copy = (place: string | null, lentTo?: string, dueOn?: string) => ({
  location: place === null ? null : { id: place },
  loan: lentTo ? { contactName: lentTo, dueOn } : null,
});
const book = (
  copies: ReturnType<typeof copy>[],
  formats: string[] = [],
  borrowedFrom?: string,
) => ({ copies, files: formats.map((format) => ({ format })), borrowedFrom });
const name = (id: string) => `Room ${id}`;

describe("placeLine", () => {
  it("names the place of the one copy", () => {
    expect(placeLine(book([copy("a")]), name)).toEqual({
      kind: "here",
      place: "Room a",
    });
    expect(placeLine(book([copy(null)]), name)).toEqual({ kind: "none" });
  });
  it("counts several copies at home", () => {
    expect(placeLine(book([copy("a"), copy("b")]), name)).toEqual({
      kind: "several",
      count: 2,
    });
  });
  it("names the copy at home beside a lent one", () => {
    expect(placeLine(book([copy("a", "Lena"), copy("b")]), name)).toEqual({
      kind: "here",
      place: "Room b",
    });
  });
  it("says who has it, with and without a day", () => {
    expect(placeLine(book([copy("a", "Lena")]), name)).toEqual({
      kind: "lent",
      person: "Lena",
      dueOn: null,
    });
    expect(placeLine(book([copy("a", "Lena", "2027-02-01")]), name)).toEqual({
      kind: "lent",
      person: "Lena",
      dueOn: "2027-02-01",
    });
  });
  it("says who lent a borrowed book", () => {
    expect(placeLine(book([], [], "Aylin"), name)).toEqual({
      kind: "borrowed",
      person: "Aylin",
    });
  });
  it("says that there is only a file", () => {
    expect(placeLine(book([], ["epub"]), name)).toEqual({ kind: "file" });
  });
  it("has nothing to say of a book nowhere at home", () => {
    expect(placeLine(book([]), name)).toBeNull();
  });
});

describe("addOptions", () => {
  it("offers what is missing", () => {
    expect(addOptions(book([]))).toEqual(["ebook", "audiobook", "copy"]);
    expect(addOptions(book([copy("a")], ["epub"]))).toEqual([
      "audiobook",
      "anotherCopy",
    ]);
    expect(addOptions(book([], ["audio", "pdf"]))).toEqual(["copy"]);
  });
});
