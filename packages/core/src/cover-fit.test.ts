import { expect, it } from "vitest";
import { coverFit } from "./cover-fit.ts";

it("shows a square or landscape cover whole", () => {
  expect(coverFit({ width: 500, height: 500 })).toBe("contain");
  expect(coverFit({ width: 600, height: 400 })).toBe("contain");
});

it("fills the tile with a portrait cover", () => {
  expect(coverFit({ width: 400, height: 600 })).toBe("cover");
  expect(coverFit({ width: 300, height: 400 })).toBe("cover");
});

it("fills the tile when the size is unknown", () => {
  expect(coverFit({ width: 0, height: 0 })).toBe("cover");
});
