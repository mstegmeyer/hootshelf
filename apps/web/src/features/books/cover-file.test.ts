import { describe, expect, it } from "vitest";
import { isImageFile } from "./cover-file";

describe("isImageFile", () => {
  it("accepts image types", () => {
    expect(isImageFile({ type: "image/jpeg" })).toBe(true);
    expect(isImageFile({ type: "image/webp" })).toBe(true);
  });

  it("refuses anything else, including a file without a type", () => {
    expect(isImageFile({ type: "text/plain" })).toBe(false);
    expect(isImageFile({ type: "application/pdf" })).toBe(false);
    expect(isImageFile({ type: "" })).toBe(false);
  });
});
