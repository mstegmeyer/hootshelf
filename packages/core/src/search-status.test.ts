import { describe, expect, it } from "vitest";
import { searchStatus } from "./search-status.ts";

const hits = (count: number, stale = false) => ({ count, stale });

describe("searchStatus", () => {
  it("asks for more letters", () => {
    expect(searchStatus("sn", hits(3, true), 100)).toBe("typeMore");
  });

  it("is searching before the first answer", () => {
    expect(searchStatus("snow", undefined, 100)).toBe("searching");
  });

  it("says what the answer to these words holds", () => {
    expect(searchStatus("snow", hits(0), 100)).toBe("nothing");
    expect(searchStatus("snow", hits(3), 100)).toBe("found");
    expect(searchStatus("snow", hits(100), 100)).toBe("tooMany");
  });

  it("says nothing of the words before while new ones are searched", () => {
    expect(searchStatus("snow", hits(0, true), 100)).toBe("searching");
    expect(searchStatus("snow", hits(3, true), 100)).toBeNull();
    expect(searchStatus("snow", hits(100, true), 100)).toBeNull();
  });
});
