import { describe, expect, it } from "vitest";
import {
  lentTitle,
  removableBook,
  removableItem,
  removalOf,
  removalOutcome,
  removalRequest,
} from "./removal";

describe("removal", () => {
  const dune = removableBook({
    id: "dune",
    title: "Dune",
    copies: [{ id: "c1" }, { id: "c2" }],
    files: [
      { id: "f1", format: "epub", createdAt: 1 },
      { id: "f2", format: "pdf", createdAt: 2 },
      { id: "f3", format: "audio", createdAt: 3 },
    ],
  });
  const emma = removableItem({
    id: "emma",
    title: "Emma",
    copyIds: ["c3"],
    files: [{ id: "f4", createdAt: 4 }],
    ebook: true,
    audiobook: false,
  });

  it("counts an e-book in two formats once", () => {
    expect(dune).toEqual({
      id: "dune",
      title: "Dune",
      copyIds: ["c1", "c2"],
      files: [
        { id: "f1", createdAt: 1 },
        { id: "f2", createdAt: 2 },
        { id: "f3", createdAt: 3 },
      ],
      ebook: true,
      audiobook: true,
    });
  });

  it("asks for the copies and files of all the books", () => {
    expect(removalRequest([dune, emma])).toEqual({
      bookIds: ["dune", "emma"],
      only: {
        copyIds: ["c1", "c2", "c3"],
        files: [
          { id: "f1", createdAt: 1 },
          { id: "f2", createdAt: 2 },
          { id: "f3", createdAt: 3 },
          { id: "f4", createdAt: 4 },
        ],
      },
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

  it("counts the books that left and names those that stay", () => {
    expect(removalOutcome([dune, emma], { inLibrary: [] })).toEqual({
      removed: 2,
      staying: [],
    });
    expect(removalOutcome([dune, emma], { inLibrary: ["emma"] })).toEqual({
      removed: 1,
      staying: ["Emma"],
    });
  });

  it("names the lent book when it is among them", () => {
    expect(lentTitle([dune, emma], "emma")).toBe("Emma");
    expect(lentTitle([dune], "emma")).toBeUndefined();
    expect(lentTitle([dune], undefined)).toBeUndefined();
  });
});
