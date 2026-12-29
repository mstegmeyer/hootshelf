import { describe, expect, it } from "vitest";
import type { LibraryItem } from "./queries";
import { withSeriesGaps } from "./series-gaps";

const book = (id: string, position: number | null): LibraryItem => ({
  id,
  title: `Book ${id}`,
  authors: [],
  language: null,
  isbns: [],
  pageCount: null,
  duration: null,
  coverUrl: null,
  thumbnailUrl: null,
  copyCount: 1,
  copyIds: [`copy-${id}`],
  files: [],
  ebook: false,
  audiobook: false,
  genre: null,
  series: { id: "s1", name: "Harry Potter", position },
  availability: "shelf",
  locationPath: [],
  lentTo: null,
  reading: null,
});

describe("withSeriesGaps", () => {
  it("inserts missing integer volumes in order", () => {
    const entries = withSeriesGaps([book("a", 1), book("b", 2), book("d", 4)]);
    expect(entries).toEqual([
      { kind: "book", item: expect.objectContaining({ id: "a" }) },
      { kind: "book", item: expect.objectContaining({ id: "b" }) },
      { kind: "gap", position: 3 },
      { kind: "book", item: expect.objectContaining({ id: "d" }) },
    ]);
  });

  it("includes missing earlier volumes and keeps fractional and unpositioned books in place", () => {
    const entries = withSeriesGaps([
      book("p", 0.5),
      book("b", 2),
      book("mid", 2.5),
      book("d", 4),
      book("u", null),
    ]);
    expect(
      entries.map((entry) =>
        entry.kind === "gap" ? `gap:${entry.position}` : entry.item.id,
      ),
    ).toEqual(["p", "gap:1", "b", "mid", "gap:3", "d", "u"]);
  });

  it("skips gap generation when there are no positioned books or too many gaps", () => {
    expect(withSeriesGaps([book("u", null)])).toEqual([
      { kind: "book", item: expect.objectContaining({ id: "u" }) },
    ]);
    expect(withSeriesGaps([book("far", 500)])).toEqual([
      { kind: "book", item: expect.objectContaining({ id: "far" }) },
    ]);
  });
});
