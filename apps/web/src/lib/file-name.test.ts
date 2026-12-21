import { expect, it } from "vitest";
import { fileName } from "./file-name";

it("takes the last segment of a path", () => {
  expect(fileName("Herbert, Frank/Dune.epub")).toBe("Dune.epub");
});

it("keeps a path without folders", () => {
  expect(fileName("Dune.epub")).toBe("Dune.epub");
});

it("names the folder of an audiobook", () => {
  expect(fileName("Herbert, Frank/Dune/")).toBe("Dune");
});
