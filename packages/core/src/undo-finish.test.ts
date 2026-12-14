import { describe, expect, it } from "vitest";
import { undoFinish } from "./undo-finish.ts";

describe("undoFinish", () => {
  it("reopens with the status the book had", () => {
    expect(undoFinish({ status: "reading" })).toEqual({
      kind: "reopen",
      status: "reading",
    });
    expect(undoFinish({ status: "want" })).toEqual({
      kind: "reopen",
      status: "want",
    });
  });

  it("clears the read-through the finish created", () => {
    expect(undoFinish(null)).toEqual({ kind: "clear" });
  });

  it("offers no undo after abandoning or finishing", () => {
    expect(undoFinish({ status: "abandoned" })).toBeNull();
    expect(undoFinish({ status: "read" })).toBeNull();
  });
});
