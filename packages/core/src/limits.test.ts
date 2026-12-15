import { describe, expect, it } from "vitest";
import {
  maxBookBatch,
  maxContactName,
  maxLoanNote,
  maxPages,
} from "./limits.ts";

describe("limits", () => {
  it("keep the numbers the API documents", () => {
    expect([maxPages, maxLoanNote, maxContactName, maxBookBatch]).toEqual([
      100_000, 500, 100, 500,
    ]);
  });
});
