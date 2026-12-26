import { describe, expect, it } from "vitest";
import { lineParams, linesQuery } from "./queries";

describe("lineParams", () => {
  it("asks within the Library's filters, under the server's names", () => {
    expect(
      lineParams(" deep snow ", 3, {
        filters: { location: "shelf-1", genre: "none", series: "s1" },
      }),
    ).toEqual({
      q: "deep snow",
      limit: "3",
      locationId: "shelf-1",
      genre: "none",
      series: "s1",
    });
  });

  it("leaves out the sort and the Library's own search words", () => {
    expect(
      lineParams("snow", 100, { filters: { q: "other", sort: "title" } }),
    ).toEqual({ q: "snow", limit: "100" });
  });

  it("asks one audiobook", () => {
    expect(lineParams("snow", 100, { fileId: "f1" })).toEqual({
      q: "snow",
      limit: "100",
      fileId: "f1",
    });
  });
});

describe("linesQuery", () => {
  it("is off until there are three letters", () => {
    expect(linesQuery("s n", 3, {}).enabled).toBe(false);
    expect(linesQuery("sno", 3, {}).enabled).toBe(true);
  });

  it("does not repeat a failed search by itself", () => {
    expect(linesQuery("sno", 3, {}).retry).toBe(false);
  });
});
