import { describe, expect, it } from "vitest";
import { audiobookOnly } from "./audiobook-only.ts";

const audio = { format: "audio" };

describe("audiobookOnly", () => {
  it("is true for a book with nothing but its audiobook", () => {
    expect(audiobookOnly({ copies: [], files: [audio] })).toBe(true);
  });

  it("is false beside a copy or an e-book", () => {
    expect(audiobookOnly({ copies: [{}], files: [audio] })).toBe(false);
    expect(
      audiobookOnly({ copies: [], files: [audio, { format: "epub" }] }),
    ).toBe(false);
  });

  it("is false for a book without files", () => {
    expect(audiobookOnly({ copies: [], files: [] })).toBe(false);
  });
});
