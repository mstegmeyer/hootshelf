import { describe, expect, it } from "vitest";
import { takeBackParts } from "./take-back.ts";

const added = { copyIds: ["new"], files: [{ id: "f", createdAt: 1 }] };

describe("takeBackParts", () => {
  it("takes only what the adding made", () => {
    const book = {
      copies: [{ id: "old" }, { id: "new", loan: null }],
      files: [{ id: "f", createdAt: 1 }],
    };
    expect(takeBackParts(added, book)).toEqual({
      copyIds: ["new"],
      files: [{ id: "f", createdAt: 1 }],
      kept: false,
    });
  });

  it("keeps a copy that was lent since, and a file that was replaced", () => {
    const book = {
      copies: [{ id: "new", loan: {} }],
      files: [{ id: "f", createdAt: 2 }],
    };
    expect(takeBackParts(added, book)).toEqual({
      copyIds: [],
      files: [],
      kept: true,
    });
  });
});
