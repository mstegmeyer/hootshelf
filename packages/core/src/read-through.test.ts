import { describe, expect, it } from "vitest";
import { startsNewReadThrough } from "./read-through.ts";

describe("startsNewReadThrough", () => {
  it("starts one when there is none", () => {
    expect(startsNewReadThrough(undefined, "reading")).toBe(true);
    expect(startsNewReadThrough(null, "want")).toBe(true);
  });

  it("starts one after a finished read-through", () => {
    expect(startsNewReadThrough({ status: "read" }, "reading")).toBe(true);
    expect(startsNewReadThrough({ status: "read" }, "abandoned")).toBe(true);
  });

  it("starts one when an abandoned book is wanted again", () => {
    expect(startsNewReadThrough({ status: "abandoned" }, "want")).toBe(true);
    expect(startsNewReadThrough({ status: "abandoned" }, "reading")).toBe(
      false,
    );
  });

  it("changes the status of one in progress", () => {
    expect(startsNewReadThrough({ status: "want" }, "reading")).toBe(false);
    expect(startsNewReadThrough({ status: "reading" }, "abandoned")).toBe(
      false,
    );
  });
});
