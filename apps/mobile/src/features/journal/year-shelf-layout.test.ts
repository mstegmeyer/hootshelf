import type { ReadFormat } from "@hootshelf/core";
import { describe, expect, it } from "vitest";
import { kindColumns, readKinds, yearShelf } from "./year-shelf-layout.ts";

const height = 150;
const hour = 3_600_000;

const read = (
  endedOn: string | null,
  pageCount: number | null,
  format: ReadFormat | null = "print",
  duration: number | null = null,
) => ({ endedOn, format, book: { pageCount, duration } });

const shelfOf = (reads: ReturnType<typeof read>[]) => {
  const months = yearShelf(reads, height);
  return {
    months,
    sizes: (month: number) =>
      months[month]?.spines.map((spine) => spine.size) ?? [],
    sum: (month: number) =>
      (months[month]?.spines ?? []).reduce((sum, { size }) => sum + size, 0),
  };
};

describe("yearShelf", () => {
  it("fills the height with the fullest month and measures the others by it", () => {
    const shelf = shelfOf([
      read("2026-09-20", 900),
      read("2026-09-02", 300),
      read("2026-01-05", 100),
      read("2026-04-05", 600),
    ]);
    expect(shelf.months.map(({ month }) => month)).toEqual([
      0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11,
    ]);
    expect(shelf.sum(8)).toBeCloseTo(height);
    expect(shelf.sizes(3)[0]).toBeCloseTo(height / 2);
    // A thin book stays a target for the eye.
    expect(shelf.sizes(0)[0]).toBeGreaterThanOrEqual(16);
  });

  it("stacks a month in the order it was read, the first at the bottom", () => {
    const shelf = shelfOf([read("2026-09-20", 900), read("2026-09-02", 300)]);
    expect(shelf.months[8]?.spines.map((spine) => spine.read.endedOn)).toEqual([
      "2026-09-02",
      "2026-09-20",
    ]);
    expect(shelf.sizes(8)[1]).toBeGreaterThan(shelf.sizes(8)[0] ?? 0);
  });

  it("keeps thin books visible beside a thick one without outgrowing the box", () => {
    const shelf = shelfOf([
      read("2026-09-01", 20),
      read("2026-09-02", 20),
      read("2026-09-03", 3000),
    ]);
    expect(Math.min(...shelf.sizes(8))).toBeGreaterThanOrEqual(16);
    expect(shelf.sum(8)).toBeCloseTo(height);
  });

  it.each([40, 200])("keeps a month of %i books in the box", (count) => {
    const shelf = shelfOf(
      Array.from({ length: count }, () => read("2026-03-01", 200, "ebook")),
    );
    expect(shelf.sum(2)).toBeLessThanOrEqual(height + 0.001);
    expect(shelf.sizes(2).length).toBeGreaterThanOrEqual(40);
    for (const spine of shelf.months[2]?.spines ?? []) {
      expect(spine.size).toBeGreaterThanOrEqual(3);
      expect(spine.icon).toBe(false);
    }
  });

  it("marks an e-book and an audiobook that have room for it", () => {
    const shelf = shelfOf([
      read("2026-05-01", 300, "print"),
      read("2026-05-02", 300, null),
      read("2026-05-03", 300, "ebook"),
      read("2026-05-04", 40, "ebook"),
      read("2026-05-05", 900, "audiobook", 10 * hour),
    ]);
    expect(shelf.months[4]?.spines.map((spine) => spine.icon)).toEqual([
      false,
      false,
      true,
      false,
      true,
    ]);
  });

  it("fills the height with the only book of a year", () => {
    expect(shelfOf([read("2026-01-01", 90)]).sizes(0)).toEqual([height]);
  });

  it("is twelve empty months without a dated read", () => {
    for (const reads of [[], [read(null, 200)]]) {
      const { months } = shelfOf(reads);
      expect(months).toHaveLength(12);
      expect(months.every((month) => month.spines.length === 0)).toBe(true);
    }
  });
});

describe("readKinds", () => {
  it("counts each kind that was read, and apart those nobody knows", () => {
    expect(
      readKinds([
        { format: null },
        { format: "audiobook" },
        { format: "print" },
        { format: "print" },
      ]),
    ).toEqual([
      { kind: "print", count: 2 },
      { kind: "audiobook", count: 1 },
      { kind: "none", count: 1 },
    ]);
  });

  it("has nothing to choose from with a single kind, or with none", () => {
    expect(readKinds([])).toEqual([]);
    expect(readKinds([{ format: "print" }, { format: "print" }])).toEqual([]);
    expect(readKinds([{ format: null }])).toEqual([]);
  });
});

describe("kindColumns", () => {
  it.each([
    ["four in a row on a phone", 4, 361, 1, 4],
    ["five in two rows", 5, 361, 1, 3],
    ["three in a row", 3, 361, 1, 3],
    ["four in two rows with large text", 4, 361, 1.2, 2],
    ["four in two rows on a narrow phone", 4, 288, 1, 2],
    ["one below the other with the largest text", 4, 361, 3.1, 1],
    ["all in a row on a wide screen with large text", 5, 672, 1.2, 5],
  ])("puts %s", (_, count, width, fontScale, columns) => {
    expect(kindColumns(count, width, fontScale)).toBe(columns);
  });
});
