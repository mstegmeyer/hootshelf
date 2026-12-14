import { describe, expect, it } from "vitest";
import { formatBadges, gridBookLabel } from "./grid-book-text.ts";

const t = (key: string) => `<${key}>`;

const book = {
  title: "Aesop's Fables",
  authors: ["Aesop"],
  availability: "shelf" as const,
  reading: null,
  ebook: false,
  audiobook: false,
};

describe("formatBadges", () => {
  it("shows no badge for a book with only print copies", () => {
    expect(formatBadges(book)).toEqual([]);
  });

  it("shows the e-book or the audiobook alone", () => {
    expect(formatBadges({ ebook: true, audiobook: false })).toEqual([
      "format.ebook",
    ]);
    expect(formatBadges({ ebook: false, audiobook: true })).toEqual([
      "format.audiobook",
    ]);
  });

  it("shows the e-book before the audiobook when a book has both", () => {
    expect(formatBadges({ ebook: true, audiobook: true })).toEqual([
      "format.ebook",
      "format.audiobook",
    ]);
  });
});

describe("gridBookLabel", () => {
  it("reads title and authors of a plain book", () => {
    expect(
      gridBookLabel({ ...book, authors: ["Aesop", "V. S. Vernon Jones"] }, t),
    ).toBe("Aesop's Fables, Aesop, V. S. Vernon Jones");
  });

  it("reads an audiobook-only book's format", () => {
    expect(gridBookLabel({ ...book, audiobook: true }, t)).toBe(
      "Aesop's Fables, Aesop, <format.audiobook>",
    );
  });

  it("reads lent, read and both formats in the order the card shows them", () => {
    expect(
      gridBookLabel(
        {
          ...book,
          availability: "lent",
          reading: { status: "read", progress: null },
          ebook: true,
          audiobook: true,
        },
        t,
      ),
    ).toBe(
      "Aesop's Fables, Aesop, <lentOutFilter>, <youReadThis>, <format.ebook>, <format.audiobook>",
    );
  });

  it("leaves out authors when the book has none", () => {
    expect(gridBookLabel({ ...book, authors: [] }, t)).toBe("Aesop's Fables");
  });
});
