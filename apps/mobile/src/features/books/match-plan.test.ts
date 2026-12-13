import { describe, expect, it } from "vitest";
import {
  type BookMatch,
  extraIsbns,
  hasReadingUnchanged,
  isbnMatchOf,
  type MatchOwnership,
  matchesToChoose,
  planAddToMatch,
  replacesExistingFile,
} from "./match-plan.ts";

const baseMatch = (overrides: Partial<BookMatch> = {}): BookMatch => ({
  book: {
    id: "b1",
    title: "Der Vorleser",
    authors: ["Bernhard Schlink"],
    isbns: ["9783257229530"],
    coverUrl: null,
    thumbnailUrl: null,
  },
  reason: "isbn",
  copies: [],
  files: [],
  borrowed: null,
  reading: null,
  ...overrides,
});

const library: MatchOwnership = {
  kind: "library",
  locationId: "loc1",
  format: "paperback",
  person: null,
};

describe("match-plan", () => {
  it("narrows to the ISBN match when one exists", () => {
    const exact = baseMatch({ reason: "isbn" });
    const other = baseMatch({
      book: { ...baseMatch().book, id: "b2" },
      reason: "title_author",
    });
    expect(isbnMatchOf([exact, other])).toBe(exact);
    expect(matchesToChoose([exact, other])).toEqual([exact]);
  });

  it("keeps title-author matches when no ISBN matches", () => {
    const other = baseMatch({ reason: "title_author" });
    expect(isbnMatchOf([other])).toBeNull();
    expect(matchesToChoose([other])).toEqual([other]);
  });

  it("adds a copy and a new ISBN for another edition", () => {
    const edition = baseMatch({
      reason: "title_author",
      book: { ...baseMatch().book, isbns: ["9783257073690"] },
    });
    expect(extraIsbns(edition, "9783257229530")).toEqual([
      "9783257073690",
      "9783257229530",
    ]);
    expect(
      planAddToMatch(edition, {
        ownership: library,
        isbn13: "9783257229530",
        today: "2026-11-02",
      }),
    ).toEqual({
      patchIsbns: ["9783257073690", "9783257229530"],
      action: {
        kind: "copy",
        bookId: "b1",
        locationId: "loc1",
        format: "paperback",
      },
    });
  });

  it("keeps the original borrowedOn day from an offline scan", () => {
    expect(
      planAddToMatch(baseMatch(), {
        ownership: {
          ...library,
          kind: "borrowed",
          person: { name: " Lena " },
          borrowedOn: "2026-10-30",
        },
        isbn13: "9783257229530",
        today: "2026-11-02",
      }),
    ).toEqual({
      patchIsbns: null,
      action: {
        kind: "borrowed",
        bookId: "b1",
        contact: { name: "Lena" },
        startedOn: "2026-10-30",
      },
    });
  });

  it("leaves an existing reading status unchanged", () => {
    const want: MatchOwnership = { ...library, kind: "reading-list" };
    const reading = baseMatch({ reading: { id: "r1", status: "reading" } });
    expect(hasReadingUnchanged(reading, want, undefined)).toBe(true);
    expect(
      planAddToMatch(reading, {
        ownership: want,
        isbn13: null,
        today: "2026-11-02",
      }),
    ).toEqual({
      patchIsbns: null,
      action: { kind: "status-kept", bookId: "b1" },
    });
  });

  it("replaces an uploaded file when the format already exists", () => {
    const match = baseMatch({ files: [{ id: "f1", format: "epub" }] });
    expect(replacesExistingFile(match, { format: "epub" })).toBe(true);
    expect(
      planAddToMatch(match, {
        file: { id: "u1", format: "epub" },
        ownership: library,
        isbn13: null,
        today: "2026-11-02",
      }),
    ).toEqual({
      patchIsbns: null,
      action: { kind: "file", bookId: "b1", upload: "u1", replace: true },
    });
  });
});
