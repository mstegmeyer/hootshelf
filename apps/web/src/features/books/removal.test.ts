import { describe, expect, it } from "vitest";
import { lentTitle, removableBook, removableItem, removalOf } from "./removal";

describe("removal", () => {
  const dune = removableBook({
    id: "dune",
    title: "Dune",
    copies: [{}, {}],
    files: [{ format: "epub" }, { format: "pdf" }, { format: "audio" }],
  });
  const emma = removableItem({
    id: "emma",
    title: "Emma",
    copyCount: 1,
    ebook: true,
    audiobook: false,
  });

  it("counts an e-book in two formats once", () => {
    expect(dune).toEqual({
      id: "dune",
      title: "Dune",
      copies: 2,
      ebook: true,
      audiobook: true,
    });
  });

  it("adds up the copies, e-books and audiobooks", () => {
    expect(removalOf([dune, emma])).toEqual({
      books: 2,
      copies: 3,
      ebooks: 2,
      audiobooks: 1,
    });
    expect(removalOf([])).toEqual({
      books: 0,
      copies: 0,
      ebooks: 0,
      audiobooks: 0,
    });
  });

  it("names the lent book when it is among them", () => {
    expect(lentTitle([dune, emma], "emma")).toBe("Emma");
    expect(lentTitle([dune], "emma")).toBeUndefined();
    expect(lentTitle([dune], undefined)).toBeUndefined();
  });
});
