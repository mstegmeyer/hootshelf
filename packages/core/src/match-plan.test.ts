import { describe, expect, it } from "vitest";
import {
  extraIsbns,
  hasReadingUnchanged,
  isbnMatchOf,
  isCertainMatch,
  isInLibrary,
  matchesToChoose,
  type PlanMatch,
  type PlanOwnership,
  planAddToMatch,
  replacesExistingFile,
  whichBook,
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
  });

  it("keeps all title-and-author matches", () => {
    const first = baseMatch({ reason: "title_author" });
    const second = baseMatch({
      book: { id: "b2", isbns: ["9783257229530"] },
      reason: "title_author",
    });
    expect(isbnMatchOf([first, second])).toBeNull();
    expect(matchesToChoose([first, second])).toEqual([first, second]);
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

  it("keeps the original borrowedOn day from an offline scan, and the due day", () => {
    expect(
      planAddToMatch(baseMatch(), {
        ownership: {
          ...library,
          kind: "borrowed",
          person: { name: " Lena " },
          borrowedOn: "2026-10-30",
          dueOn: "2026-11-30",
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
        dueOn: "2026-11-30",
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

describe("isInLibrary", () => {
  const match = {
    book: { title: "One Piece" },
    reason: "isbn",
    copies: [] as unknown[],
    files: [] as unknown[],
    borrowed: null as unknown,
  };
  const sameTitle = { ...match, reason: "title_author" };
  const isHeld = (matches: (typeof match)[], title = "One Piece") =>
    isInLibrary({ title, matches });

  it("is true for a copy, a file or a borrowed book with the ISBN", () => {
    expect(isHeld([{ ...match, copies: [{}] }])).toBe(true);
    expect(isHeld([{ ...match, files: [{}] }])).toBe(true);
    expect(isHeld([{ ...match, borrowed: {} }])).toBe(true);
  });

  it("is true for a held book with the same title and author", () => {
    expect(isHeld([match, { ...sameTitle, copies: [{}] }])).toBe(true);
  });

  it("is false for a book only known", () => {
    expect(isHeld([match])).toBe(false);
    expect(isHeld([sameTitle])).toBe(false);
    expect(isHeld([])).toBe(false);
  });

  it("is false when the held book may be another volume", () => {
    expect(isHeld([{ ...sameTitle, copies: [{}] }], "One Piece (Band 2)")).toBe(
      false,
    );
  });
});

describe("a match by title and author", () => {
  const isCertain = (a: string, b: string, reason = "title_author") => {
    const certain = isCertainMatch(a, { reason, book: { title: b } });
    expect(isCertainMatch(b, { reason, book: { title: a } })).toBe(certain);
    return certain;
  };

  it.each([
    ["The Mistake", "The Mistake"],
    ["The Mistake (Off-Campus Book 2)", "The Mistake"],
    ["Dune (Dune #1)", "Dune"],
    ["Dune (1965)", "Dune"],
    ["Der Vorleser [Roman]", "Der Vorleser"],
    ["One Piece (Band 2)", "One Piece (Band 2)"],
    ["Faust (2)", "Faust 2"],
  ])("is certain for %s and %s", (a, b) => {
    expect(isCertain(a, b)).toBe(true);
  });

  it("is not certain when a subtitle is part of only one title", () => {
    expect(isCertain("Emma", "Emma - A Novel")).toBe(false);
    expect(isCertain("Don't Panic", "Dont Panic!")).toBe(true);
  });

  it.each([
    "One Piece (Band 2)",
    "One Piece (Book 2 of 3)",
    "One Piece [Vol. II]",
    "One Piece (#2)",
    "One Piece (Tome 2) (French Edition)",
  ])("may be another volume for One Piece and %s", (title) => {
    expect(isCertain(title, "One Piece")).toBe(false);
  });

  it("is certain whatever the titles when the ISBN is the same", () => {
    expect(isCertain("One Piece (Band 2)", "One Piece", "isbn")).toBe(true);
  });
});

describe("whichBook", () => {
  const match = (id: string, title: string, reason = "title_author") => ({
    book: { id, title },
    reason,
  });
  const fox = match("1", "Fox");

  it("takes a found book as new when the library has none like it", () => {
    expect(whichBook("Fox", [])).toMatchObject({ unsure: false, chosen: null });
  });

  it("takes the one match that is certainly the book", () => {
    expect(whichBook("Fox", [fox])).toMatchObject({
      unsure: false,
      chosen: "1",
    });
  });

  it("asks when several may be the book", () => {
    const other = match("2", "Fox");
    expect(whichBook("Fox", [fox, other])).toEqual({
      likely: [fox, other],
      certain: [fox, other],
      unsure: true,
      chosen: undefined,
    });
  });

  it("asks when the one match may be another volume", () => {
    expect(whichBook("Fox", [match("1", "Fox (Band 2)")])).toMatchObject({
      certain: [],
      unsure: true,
      chosen: undefined,
    });
  });

  it("asks about no other once a book has the ISBN", () => {
    const exact = match("2", "Fox", "isbn");
    expect(whichBook("Fox", [fox, exact])).toMatchObject({
      likely: [exact],
      chosen: "2",
    });
  });
});
