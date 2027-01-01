import { describe, expect, test } from "vitest";
import { detailRows } from "./detail-rows.ts";

const book = {
  title: "Dune",
  subtitle: null,
  authors: ["Frank Herbert"],
  narrators: [] as string[],
  sortAs: "Herbert, Frank",
  series: null,
  genre: null,
  description: null,
  pageCount: 412,
  duration: null,
  publishedYear: 1965,
  language: "en",
  isbns: [] as string[],
  files: [] as { format: string }[],
};
const row = (rows: ReturnType<typeof detailRows>, key: string) =>
  rows.find((each) => each.key === key);

describe("detailRows", () => {
  test("gives a book in print no narrators and no length", () => {
    expect(detailRows(book).map(({ key }) => key)).toEqual([
      "title",
      "subtitle",
      "authors",
      "sortAs",
      "series",
      "genreId",
      "description",
      "pageCount",
      "publishedYear",
      "language",
      "isbns",
    ]);
  });

  test("gives a book with an audiobook both, its length fixed", () => {
    const rows = detailRows({
      ...book,
      duration: 60_000,
      files: [{ format: "audio" }],
    });
    expect(row(rows, "narrators")).toMatchObject({ value: [] });
    expect(row(rows, "duration")).toMatchObject({
      value: 60_000,
      fixed: true,
    });
  });

  test("keeps a length and narrators that no audiobook brought", () => {
    const rows = detailRows({ ...book, duration: 60_000, narrators: ["A"] });
    expect(row(rows, "duration")).not.toHaveProperty("fixed");
    expect(row(rows, "narrators")?.value).toEqual(["A"]);
  });

  test("has an empty subtitle as empty", () => {
    expect(row(detailRows(book), "subtitle")).toMatchObject({
      group: "work",
      value: null,
    });
  });

  test("has a number only for a book of a series", () => {
    const rows = detailRows({
      ...book,
      series: { name: "Dune", position: 2 },
    });
    expect(row(rows, "series")?.value).toBe("Dune");
    expect(row(rows, "seriesPosition")?.value).toBe(2);
  });
});
