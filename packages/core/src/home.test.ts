import { describe, expect, it } from "vitest";
import { homeOf } from "./home.ts";

const place = (id: string, parentId: string | null = null) => ({
  id,
  parentId,
});

describe("homeOf", () => {
  it("is the only place on top once a place in it has places", () => {
    const places = [
      place("home"),
      place("living", "home"),
      place("shelf", "living"),
    ];
    expect(homeOf(places)?.id).toBe("home");
  });

  it("is none while the only place on top is a room with its shelves", () => {
    expect(homeOf([place("living"), place("shelf", "living")])).toBeUndefined();
  });

  it("is none with two places on top, or with none", () => {
    const places = [
      place("living"),
      place("shelf", "living"),
      place("board", "shelf"),
      place("study"),
    ];
    expect(homeOf(places)).toBeUndefined();
    expect(homeOf([])).toBeUndefined();
  });
});
