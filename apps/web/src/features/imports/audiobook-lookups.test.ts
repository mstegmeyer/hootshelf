import { describe, expect, it } from "vitest";
import {
  audiobookLookedUp,
  audiobookPicked,
  type Fills,
  gapsLeft,
} from "./audiobook-lookups";
import { detailsOf } from "./lookups";

const found = {
  title: "Der Vorleser",
  authors: ["Bernhard Schlink"],
  description: "A printed edition." as string | null,
  genreId: null as string | null,
  publishedYear: 1997 as number | null,
  coverUrl: "https://covers.openlibrary.org/b/id/1-L.jpg" as string | null,
  coverPreviewUrl: "/preview" as string | null,
  sources: ["dnb"] as Fills["sources"],
};
const item = {
  gaps: ["description" as const, "genre" as const],
  coverUrl: "/c",
};
const answer = {
  foundBy: "title_author" as const,
  match: found,
  candidates: [found],
  doubtfulIsbns: [],
};

describe("what a lookup gives an audiobook's row", () => {
  it("fills gaps, and keeps the files' cover", () => {
    const lookup = audiobookLookedUp(item, answer);
    expect(lookup).toMatchObject({
      state: "found",
      by: "title",
      coverPreviewUrl: null,
    });
    const fills = detailsOf(lookup) ?? undefined;
    expect(fills).not.toHaveProperty("title");
    expect(gapsLeft(item.gaps, fills)).toEqual(["genre"]);
  });

  it("shows the catalogue's cover when the files have none", () => {
    expect(
      audiobookLookedUp({ ...item, coverUrl: null }, answer),
    ).toMatchObject({ coverPreviewUrl: "/preview" });
  });

  it("is a choice when no match is sure, and nothing without any", () => {
    const unsure = audiobookLookedUp(item, { ...answer, match: null });
    expect(unsure.state).toBe("unsure");
    // Sent with the import, which then does not ask once more.
    expect(gapsLeft(item.gaps, detailsOf(unsure) ?? undefined)).toEqual(
      item.gaps,
    );
    expect(
      audiobookLookedUp(item, { ...answer, match: null, candidates: [] }),
    ).toMatchObject({ state: "failed", reason: "notFound" });
  });

  it("is what the picked edition's own lookup says, completed by the search", () => {
    const full = { ...found, description: null, genreId: "novel" };
    const lookup = audiobookPicked(item, found, full, [found]);
    expect(lookup).toMatchObject({
      by: "user",
      details: { description: "A printed edition.", genreId: "novel" },
    });
  });
});
