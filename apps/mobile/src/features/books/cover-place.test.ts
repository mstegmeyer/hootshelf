import { describe, expect, it } from "vitest";
import { coverCloths } from "../../theme.ts";
import { coverColor, coverPlace } from "./cover-place.ts";

const thumbnail = "/api/v1/books/dune/cover?size=thumb&v=a.jpg";

describe("a cover's place without its picture", () => {
  it("has the cover's own colour, with text that is readable on it", () => {
    expect(coverPlace("dune", `${thumbnail}&c=d4321f`)).toEqual({
      backgroundColor: "#d4321f",
      color: "#ffffff",
    });
    expect(coverPlace("dune", `${thumbnail}&c=8dbb55`)).toEqual({
      backgroundColor: "#8dbb55",
      color: "#14201b",
    });
  });

  it("has the book's cloth colour when there is no tone or no cover", () => {
    const cloth = { backgroundColor: coverColor("dune"), color: "#ffffff" };
    expect(coverCloths).toContain(cloth.backgroundColor);
    expect(coverPlace("dune", thumbnail)).toEqual(cloth);
    expect(coverPlace("dune", null)).toEqual(cloth);
  });
});
