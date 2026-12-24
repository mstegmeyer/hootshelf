import { describe, expect, it } from "vitest";
import { parseBookQuery } from "./book-query.ts";

describe("parseBookQuery", () => {
  it.each([
    "9783257229530",
    "978-3-257-22953-0",
    " 978 3257 229530 ",
    "3257229534",
    "3-257-22953-4",
  ])("looks up the valid ISBN %s", (input) => {
    expect(parseBookQuery(input)).toEqual({
      kind: "isbn",
      isbn13: "9783257229530",
    });
  });

  it.each([
    "Momo",
    "1984",
    "9783257229531",
    "Fahrenheit 451",
    "ISBN 9783257229530",
  ])("searches by title for %s", (input) => {
    expect(parseBookQuery(input)).toEqual({ kind: "title", text: input });
  });

  it("asks nothing for an empty field", () => {
    expect(parseBookQuery("  ")).toBeNull();
  });
});
