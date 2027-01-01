import { describe, expect, it } from "vitest";
import { coverMark, formatBadges, gridBookLabel } from "./grid-book-text.ts";

const t = (key: string, values?: object) =>
  `<${[key, ...Object.values(values ?? {})].join(" ")}>`;

const book = {
  id: "b0",
  title: "Aesop's Fables",
  authors: ["Aesop"],
  availability: "shelf" as const,
  lentTo: null,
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

describe("coverMark", () => {
  const late = new Set(["b1"]);

  it("names who has a lent book, and whether it is late", () => {
    expect(
      coverMark(
        { ...book, id: "b1", availability: "lent", lentTo: "Lena" },
        late,
      ),
    ).toEqual({ kind: "lent", name: "Lena", late: true });
    expect(
      coverMark(
        { ...book, id: "b2", availability: "lent", lentTo: "Jonas" },
        late,
      ),
    ).toEqual({ kind: "lent", name: "Jonas", late: false });
  });

  it("says how far you are in a book you read", () => {
    expect(
      coverMark(
        { ...book, reading: { status: "reading", progress: 46 } },
        late,
      ),
    ).toEqual({ kind: "reading", percent: 46 });
  });

  it("says nothing without a place in the book, or once it is read", () => {
    expect(
      coverMark(
        { ...book, reading: { status: "reading", progress: null } },
        late,
      ),
    ).toBeNull();
    expect(
      coverMark({ ...book, reading: { status: "read", progress: null } }, late),
    ).toBeNull();
  });

  it("names who has a book that you read at the same time", () => {
    expect(
      coverMark(
        {
          ...book,
          availability: "lent",
          lentTo: "Jonas",
          reading: { status: "reading", progress: 46 },
        },
        late,
      ),
    ).toEqual({ kind: "lent", name: "Jonas", late: false });
  });

  it("does not call a copy late while another one is here", () => {
    expect(coverMark({ ...book, id: "b1" }, late)).toBeNull();
  });
});

describe("gridBookLabel", () => {
  it("reads title and authors of a plain book", () => {
    expect(
      gridBookLabel(
        { ...book, authors: ["Aesop", "V. S. Vernon Jones"] },
        null,
        t,
      ),
    ).toBe("Aesop's Fables, Aesop, V. S. Vernon Jones");
  });

  it("reads an audiobook-only book's format", () => {
    expect(gridBookLabel({ ...book, audiobook: true }, null, t)).toBe(
      "Aesop's Fables, Aesop, <format.audiobook>",
    );
  });

  it("reads the mark in words", () => {
    expect(
      gridBookLabel(book, { kind: "lent", name: "Lena", late: true }, t),
    ).toBe("Aesop's Fables, Aesop, <lentTo Lena>, <late>");
    expect(
      gridBookLabel(book, { kind: "lent", name: "Lena", late: false }, t),
    ).toBe("Aesop's Fables, Aesop, <lentTo Lena>");
    expect(gridBookLabel(book, { kind: "reading", percent: 46 }, t)).toBe(
      "Aesop's Fables, Aesop, <readingProgress 46>",
    );
  });

  it("reads lent, read and both formats in the order the card shows them", () => {
    expect(
      gridBookLabel(
        {
          ...book,
          reading: { status: "read", progress: null },
          ebook: true,
          audiobook: true,
        },
        { kind: "lent", name: "Lena", late: false },
        t,
      ),
    ).toBe(
      "Aesop's Fables, Aesop, <lentTo Lena>, <youReadThis>, <format.ebook>, <format.audiobook>",
    );
  });

  it("leaves out authors when the book has none", () => {
    expect(gridBookLabel({ ...book, authors: [] }, null, t)).toBe(
      "Aesop's Fables",
    );
  });
});
