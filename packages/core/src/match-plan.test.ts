import { describe, expect, it } from "vitest";
import {
  canCreateSeparate,
  extraIsbns,
  hasReadingUnchanged,
  isbnMatchOf,
  matchesToChoose,
  type PlanMatch,
  type PlanOwnership,
  planAddToMatch,
  replacesExistingFile,
} from "./match-plan.ts";

const baseMatch = (overrides: Partial<PlanMatch> = {}): PlanMatch => ({
  book: { id: "b1", isbns: ["9783257229530"] },
  reason: "isbn",
  files: [],
  reading: null,
  ...overrides,
});

const library: PlanOwnership = {
  kind: "library",
  locationId: "loc1",
  format: "paperback",
  person: null,
};

const today = "2026-11-02";

describe("match selection helpers", () => {
  it("narrows choices to the ISBN match when one exists", () => {
    const exact = baseMatch({ reason: "isbn" });
    const edition = baseMatch({
      book: { id: "b2", isbns: ["9783257073690"] },
      reason: "title_author",
    });
    expect(isbnMatchOf([exact, edition])).toBe(exact);
    expect(matchesToChoose([exact, edition])).toEqual([exact]);
    expect(canCreateSeparate([exact, edition])).toBe(false);
  });

  it("keeps all title-and-author matches and allows a separate book", () => {
    const first = baseMatch({ reason: "title_author" });
    const second = baseMatch({
      book: { id: "b2", isbns: ["9783257229530"] },
      reason: "title_author",
    });
    expect(isbnMatchOf([first, second])).toBeNull();
    expect(matchesToChoose([first, second])).toEqual([first, second]);
    expect(canCreateSeparate([first, second])).toBe(true);
    expect(canCreateSeparate([])).toBe(true);
  });

  it("detects when attaching a file replaces an existing format", () => {
    const withPdf = baseMatch({ files: [{ format: "pdf" }] });
    expect(replacesExistingFile(withPdf, { format: "pdf" })).toBe(true);
    expect(replacesExistingFile(withPdf, { format: "epub" })).toBe(false);
    expect(replacesExistingFile(withPdf, { format: "audio" })).toBe(false);

    const withAudio = baseMatch({ files: [{ format: "audio" }] });
    expect(replacesExistingFile(withAudio, { format: "audio" })).toBe(true);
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
      book: { id: "b1", isbns: ["9783257073690"] },
    });
    expect(extraIsbns(edition, "9783257229530")).toEqual([
      "9783257073690",
      "9783257229530",
    ]);
    expect(
      planAddToMatch(edition, {
        ownership: library,
        isbn13: "9783257229530",
        today,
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

  it("records a borrowed loan with trimmed new contact name from today", () => {
    expect(
      planAddToMatch(baseMatch(), {
        ownership: {
          ...library,
          kind: "borrowed",
          person: { name: " Lena " },
        },
        isbn13: "9783257229530",
        today,
      }),
    ).toEqual({
      patchIsbns: null,
      action: {
        kind: "borrowed",
        bookId: "b1",
        contact: { name: "Lena" },
        startedOn: today,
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
        today,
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

  it("sets want to read only when the user has no reading status", () => {
    const want: PlanOwnership = { ...library, kind: "reading-list" };
    expect(
      planAddToMatch(baseMatch({ reading: null }), {
        ownership: want,
        isbn13: null,
        today,
      }),
    ).toEqual({
      patchIsbns: null,
      action: { kind: "want", bookId: "b1", date: today },
    });

    const reading = baseMatch({ reading: { id: "r1", status: "reading" } });
    expect(hasReadingUnchanged(reading, want, undefined)).toBe(true);
    expect(hasReadingUnchanged(baseMatch(), want, undefined)).toBe(false);
    expect(hasReadingUnchanged(reading, want, { id: "u1" })).toBe(false);
    expect(
      planAddToMatch(reading, { ownership: want, isbn13: null, today }),
    ).toEqual({
      patchIsbns: null,
      action: { kind: "status-kept", bookId: "b1" },
    });
  });

  it("attaches an uploaded file, replacing when the format already exists", () => {
    const match = baseMatch({ files: [{ format: "epub" }] });
    expect(
      planAddToMatch(match, {
        file: { id: "u1", format: "epub" },
        ownership: library,
        isbn13: null,
        today,
      }),
    ).toEqual({
      patchIsbns: null,
      action: { kind: "file", bookId: "b1", upload: "u1", replace: true },
    });
    expect(
      planAddToMatch(match, {
        file: { id: "u2", format: "pdf" },
        ownership: library,
        isbn13: null,
        today,
      }),
    ).toEqual({
      patchIsbns: null,
      action: { kind: "file", bookId: "b1", upload: "u2", replace: false },
    });
  });
});
