import { describe, expect, it } from "vitest";
import { coverCloths } from "../../theme.ts";
import { coverColor, coverPlace, coverTransition } from "./cover-place.ts";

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

describe("the change to a cover's picture", () => {
  it("fades in what comes from the server, once", () => {
    expect(coverTransition(null)).toEqual({
      duration: 160,
      skipOnCacheHit: "all",
    });
  });

  it("does not fade over a thumbnail stored on the phone", () => {
    expect(coverTransition("file:///thumbnails/dune.jpg")).toBeNull();
  });
});
