import { describe, expect, it } from "vitest";
import {
  canCreateSeparate,
  extraIsbns,
  hasReadingUnchanged,
  isbnMatchOf,
  matchesToChoose,
  planAddToMatch,
  replacesExistingFile,
} from "./match-plan";
import type { Ownership } from "./ownership";
import type { BookMatch } from "./queries";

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

const library: Ownership = {
  kind: "library",
  locationId: "loc1",
  format: "paperback",
  person: null,
};

describe("match selection helpers", () => {
  it("narrows choices to the ISBN match when one exists", () => {
    const exact = baseMatch({ reason: "isbn" });
    const edition = baseMatch({
      book: { ...baseMatch().book, id: "b2", isbns: ["9783257073690"] },
      reason: "title_author",
    });
    expect(isbnMatchOf([exact, edition])).toBe(exact);
    expect(matchesToChoose([exact, edition])).toEqual([exact]);
    expect(canCreateSeparate([exact, edition])).toBe(false);
  });

  it("keeps all title-and-author matches and allows a separate book", () => {
    const first = baseMatch({ reason: "title_author" });
    const second = baseMatch({
      book: { ...baseMatch().book, id: "b2" },
      reason: "title_author",
    });
    expect(isbnMatchOf([first, second])).toBeNull();
    expect(matchesToChoose([first, second])).toEqual([first, second]);
    expect(canCreateSeparate([first, second])).toBe(true);
    expect(canCreateSeparate([])).toBe(true);
  });

  it("detects when attaching a file replaces an existing format", () => {
    const withPdf = baseMatch({ files: [{ id: "f1", format: "pdf" }] });
    expect(
      replacesExistingFile(withPdf, { kind: "ebook", format: "pdf" }),
    ).toBe(true);
    expect(
      replacesExistingFile(withPdf, { kind: "ebook", format: "epub" }),
    ).toBe(false);
    expect(replacesExistingFile(withPdf, { kind: "audiobook" })).toBe(false);

    const withAudio = baseMatch({ files: [{ id: "f2", format: "audio" }] });
    expect(replacesExistingFile(withAudio, { kind: "audiobook" })).toBe(true);
  });

  it("adds only an ISBN the book does not already carry", () => {
    const match = baseMatch();
    expect(extraIsbns(match, "9783257229530")).toBeNull();
    expect(extraIsbns(match, null)).toBeNull();
    expect(extraIsbns(match, "9783257073690")).toEqual([
      "9783257229530",
      "9783257073690",
    ]);
  });
});

describe("planAddToMatch", () => {
  it("adds a copy and a new ISBN for another edition", () => {
    const edition = baseMatch({
      reason: "title_author",
      book: { ...baseMatch().book, isbns: ["9783257073690"] },
    });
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

  it("records a borrowed loan with trimmed new contact name", () => {
    expect(
      planAddToMatch(baseMatch(), {
        ownership: {
          ...library,
          kind: "borrowed",
          person: { name: " Lena " },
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
        startedOn: "2026-11-02",
      },
    });
  });

  it("sets want to read only when the user has no reading status", () => {
    const want: Ownership = { ...library, kind: "reading-list" };
    expect(
      planAddToMatch(baseMatch({ reading: null }), {
        ownership: want,
        isbn13: null,
        today: "2026-11-02",
      }),
    ).toEqual({
      patchIsbns: null,
      action: { kind: "want", bookId: "b1", date: "2026-11-02" },
    });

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

  it("attaches an uploaded file, replacing when the format already exists", () => {
    const match = baseMatch({ files: [{ id: "f1", format: "epub" }] });
    expect(
      planAddToMatch(match, {
        file: { id: "u1", kind: "ebook", format: "epub" },
        ownership: library,
        isbn13: null,
        today: "2026-11-02",
      }),
    ).toEqual({
      patchIsbns: null,
      action: { kind: "file", bookId: "b1", upload: "u1", replace: true },
    });
    expect(
      planAddToMatch(match, {
        file: { id: "u2", kind: "ebook", format: "pdf" },
        ownership: library,
        isbn13: null,
        today: "2026-11-02",
      }),
    ).toEqual({
      patchIsbns: null,
      action: { kind: "file", bookId: "b1", upload: "u2", replace: false },
    });
  });
});
