import { describe, expect, it } from "vitest";
import { addWords } from "./add-words.ts";

const words = (key: string, values: object = {}) => ({
  idle: `button.${key}`,
  done: `done.${key}`,
  added: `added.${key}`,
  values,
});

describe("the words of adding a book", () => {
  it("names the place it goes to", () => {
    expect(addWords({ kind: "library", place: "Hall" })).toEqual(
      words("place", { place: "Hall" }),
    );
    expect(addWords({ kind: "library" })).toEqual(words("library"));
  });

  it("names whom a borrowed book comes from", () => {
    expect(addWords({ kind: "borrowed", person: "Mara" })).toEqual(
      words("borrowed", { person: "Mara" }),
    );
    expect(addWords({ kind: "borrowed", place: "Hall" })).toEqual({
      ...words("borrowed", { person: "" }),
      idle: "button.borrowedNobody",
    });
  });

  it("names no place for a wish", () => {
    expect(addWords({ kind: "reading-list", place: "Hall" })).toEqual(
      words("wish"),
    );
  });
});
