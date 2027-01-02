import { describe, expect, it } from "vitest";
import {
  addAllWithoutDetails,
  buildApplyDecisions,
  defaultAction,
  mergeLookupBatch,
  openRepeats,
  type RowAction,
  readingGroupOf,
  readingImportCount,
  repeatedRows,
  resolvedAction,
  rowBucket,
} from "./reading-choices";
import type { ReadingImportPreview, ReadingImportRow } from "./reading-queries";

const makeRow = (
  index: number,
  overrides: Partial<ReadingImportRow> = {},
): ReadingImportRow => ({
  index,
  line: index + 1,
  title: `Book ${index}`,
  authors: ["Author"],
  isbns: [],
  pageCount: null,
  publishedYear: null,
  status: "read",
  startedOn: null,
  endedOn: "2024-01-01",
  rating: 4,
  note: null,
  unreadable: [],
  match: null,
  candidate: null,
  lookupState: "pending",
  ...overrides,
});

const matchedRow = makeRow(0, {
  lookupState: "skipped",
  match: {
    bookId: "b1",
    title: "Book 0",
    authors: ["Author"],
    isbns: ["9780441013593"],
    coverUrl: null,
    thumbnailUrl: null,
    reason: "isbn",
    alreadyImported: false,
  },
});

const alreadyRow = makeRow(1, {
  lookupState: "skipped",
  match: {
    bookId: "b2",
    title: "Book 1",
    authors: ["Author"],
    isbns: [],
    coverUrl: null,
    thumbnailUrl: null,
    reason: "title_author",
    alreadyImported: true,
  },
});

const lookedUpRow = makeRow(2, {
  lookupState: "found",
  candidate: {
    isbn13: "9781635575637",
    title: "Piranesi",
    subtitle: null,
    authors: ["Susanna Clarke"],
    description: null,
    pageCount: 272,
    publishedYear: 2020,
    language: "en",
    coverUrl: null,
    coverPreviewUrl: null,
    sources: ["openlibrary"],
    genreId: null,
    series: null,
  },
});

const notFoundRow = makeRow(3, { lookupState: "not_found" });

describe("reading-choices", () => {
  it("puts each kind of row in its group", () => {
    const none = new Map<number, RowAction>();
    const group = (row: ReadingImportRow, overrides = none) =>
      readingGroupOf(row, overrides);
    expect(group(matchedRow)).toBe("ready");
    expect(group(lookedUpRow)).toBe("ready");
    expect(group(makeRow(4, { lookupState: "pending" }))).toBe("ready");
    expect(group(notFoundRow)).toBe("decision");
    expect(group(alreadyRow)).toBe("here");
    for (const action of ["create", "skip"] as const) {
      expect(group(notFoundRow, new Map([[3, action]]))).toBe("ready");
    }
  });

  it("sends an undecided row as skip", () => {
    const rows = [matchedRow, alreadyRow, lookedUpRow, notFoundRow];
    expect(
      buildApplyDecisions(rows, new Map()).map((row) => row.action),
    ).toEqual(["match", "skip", "create", "skip"]);
    expect(buildApplyDecisions(rows, new Map([[3, "create"]])).at(-1)).toEqual({
      index: 3,
      action: "create",
    });
    expect(readingImportCount(rows, new Map())).toBe(2);
    expect(defaultAction(alreadyRow)).toBe("skip");
    expect(resolvedAction(matchedRow, new Map([[0, "skip"]]))).toBe("skip");
    expect(rowBucket(lookedUpRow)).toBe("looked_up");
  });

  it("adds without details only what is undecided", () => {
    const rows = [
      matchedRow,
      notFoundRow,
      makeRow(4, { lookupState: "not_found" }),
    ];
    const chosen = new Map<number, RowAction>([[4, "skip"]]);
    expect(addAllWithoutDetails(rows, chosen)).toEqual(
      new Map([
        [4, "skip"],
        [3, "create"],
      ]),
    );
  });

  it("asks about rows that stand twice until one of them is chosen", () => {
    const twice = (index: number, endedOn: string) =>
      makeRow(index, { title: "Dune", lookupState: "found", endedOn });
    const rows = [twice(0, "2023-01-01"), twice(1, "2024-01-01")];
    const open = openRepeats(rows, new Map());
    expect([...open]).toEqual([0, 1]);
    const first = rows[0] as ReadingImportRow;
    expect(readingGroupOf(first, new Map(), open)).toBe("decision");
    expect(readingImportCount(rows, new Map())).toBe(0);
    const one = new Map<number, RowAction>([
      [0, "create"],
      [1, "skip"],
    ]);
    expect(openRepeats(rows, one).size).toBe(0);
    expect(readingImportCount(rows, one)).toBe(1);
  });

  it("leaves a row that the history has out of the rows that stand twice", () => {
    const rows = [makeRow(0, { title: "Book 1" }), { ...alreadyRow, index: 1 }];
    expect(openRepeats(rows, new Map()).size).toBe(0);
  });

  it("counts a read that stands twice with the same day once", () => {
    const rows = [makeRow(0, { title: "Dune" }), makeRow(1, { title: "Dune" })];
    const both = new Map<number, RowAction>([
      [0, "create"],
      [1, "create"],
    ]);
    expect(readingImportCount(rows, both)).toBe(1);
  });

  it("does not hold an earlier answer against a match found later", () => {
    const early = new Map<number, RowAction>([[0, "create"]]);
    expect(resolvedAction(matchedRow, early)).toBe("match");
    expect(buildApplyDecisions([matchedRow], early)).toEqual([
      { index: 0, action: "match", bookId: "b1" },
    ]);
    const known = new Map<number, RowAction>([[1, "create"]]);
    expect(readingGroupOf(alreadyRow, known)).toBe("here");
    expect(resolvedAction(alreadyRow, known)).toBe("skip");
  });

  it("takes a matched row as a new book only when the person said so", () => {
    const own = new Map<number, RowAction>([[0, "new"]]);
    expect(readingGroupOf(matchedRow, own)).toBe("ready");
    expect(buildApplyDecisions([matchedRow], own)).toEqual([
      { index: 0, action: "create", isNew: true },
    ]);
  });

  it("merges lookup batches without losing a choice", () => {
    const preview: ReadingImportPreview = {
      id: "imp-1",
      source: "goodreads",
      createdAt: 1000,
      rows: [matchedRow, makeRow(1, { lookupState: "pending" })],
      skippedRows: 0,
      skippedLines: [],
      pendingLookups: 1,
    };
    const merged = mergeLookupBatch(preview, [{ ...lookedUpRow, index: 1 }], 0);
    expect(merged.pendingLookups).toBe(0);
    expect(merged.rows[1]?.lookupState).toBe("found");
  });

  it("flags a book that repeats an earlier row by ISBN or title and author", () => {
    const rows = [
      makeRow(0, { line: 1, title: "Dune", isbns: ["9780441013593"] }),
      makeRow(1, { line: 2, title: "Piranesi", authors: ["Susanna Clarke"] }),
      makeRow(2, {
        line: 3,
        title: "Dune (Special)",
        isbns: ["9780441013593"],
      }),
      makeRow(3, { line: 4, title: " PIRANÉSI ", authors: ["susanna clarke"] }),
      makeRow(4, { line: 5, title: "Piranesi", authors: ["Someone Else"] }),
    ];
    expect(repeatedRows(rows)).toEqual(
      new Map([
        [2, 1],
        [3, 2],
      ]),
    );
  });
});
