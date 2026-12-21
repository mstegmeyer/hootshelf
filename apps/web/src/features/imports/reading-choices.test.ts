import { describe, expect, it } from "vitest";
import {
  buildApplyDecisions,
  defaultAction,
  filterCounts,
  filterRows,
  mergeLookupBatch,
  repeatedRows,
  resolvedAction,
  rowBucket,
  selectedImportCount,
  unreadableCount,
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
  it("classifies rows and picks sensible default actions", () => {
    expect(rowBucket(matchedRow)).toBe("matched");
    expect(defaultAction(matchedRow)).toBe("match");

    expect(rowBucket(alreadyRow)).toBe("matched");
    expect(defaultAction(alreadyRow)).toBe("skip");

    expect(rowBucket(lookedUpRow)).toBe("looked_up");
    expect(defaultAction(lookedUpRow)).toBe("create");

    expect(rowBucket(notFoundRow)).toBe("not_found");
    expect(defaultAction(notFoundRow)).toBe("create");
  });

  it("computes filter counts and filters rows", () => {
    const rows = [matchedRow, alreadyRow, lookedUpRow, notFoundRow];
    expect(filterCounts(rows)).toEqual({
      all: 4,
      matched: 2,
      lookedUp: 1,
      notFound: 1,
      alreadyImported: 1,
    });
    expect(filterRows(rows, "matched")).toHaveLength(2);
    expect(filterRows(rows, "looked_up")).toEqual([lookedUpRow]);
    expect(filterRows(rows, "not_found")).toEqual([notFoundRow]);
    expect(filterRows(rows, "already_imported")).toEqual([alreadyRow]);
  });

  it("merges lookup batches and builds apply decisions with overrides", () => {
    const preview: ReadingImportPreview = {
      id: "imp-1",
      source: "goodreads",
      createdAt: 1000,
      rows: [matchedRow, makeRow(1, { lookupState: "pending" })],
      skippedRows: 0,
      pendingLookups: 1,
    };

    const merged = mergeLookupBatch(preview, [{ ...lookedUpRow, index: 1 }], 0);
    expect(merged.pendingLookups).toBe(0);
    expect(merged.rows[1]?.lookupState).toBe("found");

    const overrides = new Map<number, "match" | "create" | "skip">([
      [0, "skip"],
    ]);
    expect(resolvedAction(matchedRow, overrides)).toBe("skip");
    expect(selectedImportCount(merged.rows, overrides)).toBe(1);
    expect(buildApplyDecisions(merged.rows, overrides)).toEqual([
      { index: 0, action: "skip" },
      { index: 1, action: "create" },
    ]);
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

  it("counts rows with unreadable cells", () => {
    const rows = [makeRow(0), makeRow(1, { unreadable: ["dates", "rating"] })];
    expect(unreadableCount(rows)).toBe(1);
  });
});
