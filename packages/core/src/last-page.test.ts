import { describe, expect, it } from "vitest";
import { finishesBook, isFinalEntry } from "./last-page.ts";

describe("finishesBook", () => {
  it("finishes on the last page", () => {
    expect(finishesBook(300, 300)).toBe(true);
  });

  it("does not finish before the last page", () => {
    expect(finishesBook(299, 300)).toBe(false);
    expect(finishesBook(0, 300)).toBe(false);
  });

  it("does not finish without a page or a page count", () => {
    expect(finishesBook(undefined, 300)).toBe(false);
    expect(finishesBook(null, 300)).toBe(false);
    expect(finishesBook(300, null)).toBe(false);
    expect(finishesBook(300, undefined)).toBe(false);
  });
});

it("knows the entry finishing gave a read-through", () => {
  const book = { pageCount: 300, duration: 36_000 };
  const read = { endedOn: "2026-11-20" };
  const entry = (date: string, page: number | null, time: number | null) => ({
    date,
    page,
    time,
  });
  expect(isFinalEntry(entry("2026-11-20", 300, null), read, book)).toBe(true);
  expect(isFinalEntry(entry("2026-11-20", null, 36_000), read, book)).toBe(
    true,
  );
  expect(isFinalEntry(entry("2026-11-20", 299, null), read, book)).toBe(false);
  expect(isFinalEntry(entry("2026-11-19", 300, null), read, book)).toBe(false);
  expect(
    isFinalEntry(entry("2026-11-20", 300, null), { endedOn: null }, book),
  ).toBe(false);
  expect(
    isFinalEntry(entry("2026-11-20", 300, null), read, {
      pageCount: null,
      duration: null,
    }),
  ).toBe(false);
});
