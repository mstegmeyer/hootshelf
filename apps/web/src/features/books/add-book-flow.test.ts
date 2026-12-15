import { describe, expect, it } from "vitest";
import { fromCandidate } from "./add-book-flow";
import type { Candidate } from "./queries";

const candidate = (series: Candidate["series"]) =>
  ({
    title: "Werther",
    subtitle: null,
    authors: [],
    description: null,
    pageCount: null,
    publishedYear: null,
    language: null,
    genreId: null,
    isbn13: null,
    coverUrl: null,
    sources: [],
    series,
  }) as unknown as Candidate;

describe("fromCandidate", () => {
  it("offers a series the library lacks instead of filling it in", () => {
    const payload = fromCandidate(
      candidate({ id: null, name: "Reclam", position: 1 }),
    );
    expect(payload.series).toBeNull();
    expect(payload.seriesPosition).toBeNull();
    expect(payload.seriesSuggestion).toEqual({ name: "Reclam", position: 1 });
  });

  it("fills in a series the library has", () => {
    const payload = fromCandidate(
      candidate({ id: "s1", name: "Reclam", position: 1 }),
    );
    expect(payload.series).toEqual({ id: "s1" });
    expect(payload.seriesPosition).toBe(1);
    expect(payload.seriesSuggestion).toBeUndefined();
  });
});
