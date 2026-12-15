import { describe, expect, test } from "vitest";
import { explainOutcome } from "./outcome.ts";

describe("explaining a download's outcome", () => {
  test("says nothing when the file came or the person cancelled", () => {
    expect(explainOutcome("downloaded")).toBeNull();
    expect(explainOutcome("cancelled")).toBeNull();
  });

  test("names the network and refreshes when the server was unreachable", () => {
    expect(explainOutcome("unreachable")).toEqual({
      key: "errors.network",
      refresh: true,
    });
  });

  test("gives the generic error without refreshing when the server refused", () => {
    expect(explainOutcome("refused")).toEqual({
      key: "errors.generic",
      refresh: false,
    });
  });
});
