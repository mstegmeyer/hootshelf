import { describe, expect, it } from "vitest";
import { parseJournalSearch } from "./search";

describe("parseJournalSearch", () => {
  it("keeps what the Journal knows", () => {
    const search = { year: 2025, who: "u1", kind: "ebook", list: "stopped" };
    expect(parseJournalSearch({ ...search, add: true })).toEqual(search);
    expect(parseJournalSearch({ kind: "unknown" }).kind).toBe("unknown");
  });

  it("drops what it cannot show", () => {
    expect(
      parseJournalSearch({ year: 20.5, who: 3, kind: "pdf", list: "all" }),
    ).toEqual({});
    expect(parseJournalSearch({ year: "2025" })).toEqual({});
    expect(parseJournalSearch({ year: 10_000 })).toEqual({});
  });
});
