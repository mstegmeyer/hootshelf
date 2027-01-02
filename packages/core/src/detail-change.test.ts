import { describe, expect, test } from "vitest";
import {
  detailBefore,
  detailChange,
  detailDraft,
  detailStill,
  type EditedBook,
  standingOffers,
} from "./detail-change.ts";

const book: EditedBook = {
  title: "Dune",
  subtitle: "A novel",
  authors: ["Frank Herbert"],
  narrators: [],
  sortAs: "Herbert, Frank",
  series: { name: "Dune", position: 1 },
  genre: null,
  description: null,
  pageCount: 412,
  duration: null,
  publishedYear: 1965,
  language: "en",
  isbns: ["9783161484100"],
  files: [],
};

describe("detailChange", () => {
  test("sends the one field alone", () => {
    expect(detailChange(book, "publishedYear", "2005")).toEqual({
      change: { publishedYear: 2005 },
    });
  });

  test("has the sort name guessed anew for a new first author", () => {
    expect(detailChange(book, "authors", "Brian Herbert")).toEqual({
      change: { authors: ["Brian Herbert"], sortAs: "" },
    });
  });

  test("keeps the sort name for a second author, and one of one's own", () => {
    expect(detailChange(book, "authors", "Frank Herbert\nKevin J. A.")).toEqual(
      {
        change: {
          authors: ["Frank Herbert", "Kevin J. A."],
          sortAs: "Herbert, Frank",
        },
      },
    );
    const own = { ...book, sortAs: "Dune man" };
    expect(detailChange(own, "authors", "Brian Herbert")).toEqual({
      change: { authors: ["Brian Herbert"], sortAs: "Dune man" },
    });
  });

  test("clears the subtitle with null, not an empty text", () => {
    expect(detailChange(book, "subtitle", "  ")).toEqual({
      change: { subtitle: null },
    });
  });

  test("drops the empty fields of a list of names", () => {
    expect(detailChange(book, "narrators", "Ann\n\n Bo \n")).toEqual({
      change: { narrators: ["Ann", "Bo"] },
    });
  });

  test("gives a reason for what cannot be", () => {
    expect(detailChange(book, "title", " ")).toEqual({ reason: "noTitle" });
    expect(detailChange(book, "authors", "\n")).toEqual({ reason: "noAuthor" });
    expect(detailChange(book, "pageCount", "0")).toEqual({
      reason: "noNumber",
    });
    expect(detailChange(book, "publishedYear", "12x")).toEqual({
      reason: "noYear",
    });
    expect(detailChange(book, "seriesPosition", "x")).toEqual({
      reason: "noPosition",
    });
    expect(detailChange(book, "isbns", "123")).toEqual({
      reason: "isbnInvalid",
    });
  });

  test("takes a decimal number in a series with a comma", () => {
    expect(detailChange(book, "seriesPosition", "1,5")).toEqual({
      change: { seriesPosition: 1.5 },
    });
  });

  test("names a series, or leaves it", () => {
    expect(detailChange(book, "series", "Arrakis")).toEqual({
      change: { seriesName: "Arrakis" },
    });
    expect(detailChange(book, "series", "")).toEqual({
      change: { seriesId: null },
    });
  });
});

describe("taking it back", () => {
  test("sends a series by its name and number", () => {
    expect(detailBefore(book, "series")).toEqual({
      seriesName: "Dune",
      seriesPosition: 1,
    });
    expect(detailBefore({ ...book, series: null }, "series")).toEqual({
      seriesId: null,
    });
  });

  test("sends the sort name back with the authors", () => {
    expect(detailBefore(book, "authors")).toEqual({
      authors: ["Frank Herbert"],
      sortAs: "Herbert, Frank",
    });
  });

  test("is for the value that was saved alone", () => {
    const change = { publishedYear: 1965 };
    expect(detailStill(book, "publishedYear", change)).toBe(true);
    expect(
      detailStill({ ...book, publishedYear: 1966 }, "publishedYear", change),
    ).toBe(false);
    expect(detailStill(book, "sortAs", { sortAs: "" })).toBe(true);
    expect(detailStill(book, "series", { seriesName: "Dune" })).toBe(true);
    expect(detailStill(book, "series", { seriesId: null })).toBe(false);
  });
});

test("writes a list of names one to a line", () => {
  expect(detailDraft(book, "isbns")).toBe("9783161484100");
  expect(detailDraft(book, "description")).toBe("");
  expect(detailDraft(book, "pageCount")).toBe("412");
});

describe("standingOffers", () => {
  const answer = {
    mine: { pageCount: 412, publishedYear: 1965 },
    theirs: { pageCount: 884, publishedYear: 1966 },
  };
  const asked = book.isbns.join();

  test("offers what differs for rows that still hold what was compared", () => {
    const changed = { ...book, publishedYear: 1970 };
    expect(standingOffers(changed, { answer, asked }, [])).toEqual({
      pageCount: 884,
    });
    expect(standingOffers(book, { answer, asked }, ["pageCount"])).toEqual({
      publishedYear: 1966,
    });
  });

  test("offers nothing once the ISBNs are others", () => {
    const other = { ...book, isbns: ["9780306406157"] };
    expect(standingOffers(other, { answer, asked }, [])).toBeNull();
  });
});
