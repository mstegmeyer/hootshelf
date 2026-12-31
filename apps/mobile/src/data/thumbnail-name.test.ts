import { describe, expect, test } from "vitest";
import { coverUrls } from "./library.ts";
import { thumbnailName, withoutTone } from "./thumbnail-name.ts";

const id = "0b9e7c1a-1111-4222-8333-444455556666";
const thumbnail = (coverPath: string, tone: string | null) =>
  coverUrls(id, coverPath, tone).thumbnailUrl ?? "";

describe("thumbnailName", () => {
  test("is the one the released apps gave the file, with and without a tone", () => {
    const name = `_api_v1_books_${id}_cover_size_thumb_v_a.jpg`;
    expect(thumbnailName(thumbnail("a.jpg", null))).toBe(name);
    expect(thumbnail("a.jpg", "#d4321f")).toContain("&c=d4321f");
    expect(thumbnailName(thumbnail("a.jpg", "#d4321f"))).toBe(name);
  });

  test("changes with the cover", () => {
    expect(thumbnailName(thumbnail("b.jpg", "#d4321f"))).not.toBe(
      thumbnailName(thumbnail("a.jpg", "#d4321f")),
    );
  });
});

test("withoutTone gives the address from before tones and touches no other", () => {
  const { coverUrl } = coverUrls(id, "a.jpg", "#d4321f");
  expect(withoutTone(coverUrl ?? "")).toBe(
    coverUrls(id, "a.jpg", null).coverUrl,
  );
  const cataloguePath = "/api/v1/metadata/cover?url=a&x=1";
  expect(withoutTone(cataloguePath)).toBe(cataloguePath);
});
