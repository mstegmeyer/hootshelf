import { describe, expect, it } from "vitest";
import { ApiError } from "./errors.ts";
import { decodeCursor, toPage } from "./pagination.ts";

const encode = (value: unknown) =>
  Buffer.from(JSON.stringify(value)).toString("base64url");

describe("decodeCursor", () => {
  it("decodes cursors matching the expected shape", () => {
    expect(
      decodeCursor(encode(["2026-11-01", "id-1"]), ["string", "string"]),
    ).toEqual(["2026-11-01", "id-1"]);
    expect(
      decodeCursor(encode([1700000000, "id-1"]), ["number", "string"]),
    ).toEqual([1700000000, "id-1"]);
    expect(decodeCursor(encode([null, "id-1"]), ["string?", "string"])).toEqual(
      [null, "id-1"],
    );
    expect(
      decodeCursor(encode(["2026-11-01", "id-1"]), ["string?", "string"]),
    ).toEqual(["2026-11-01", "id-1"]);
  });

  it("rejects malformed, wrong-length, or wrong-type cursors with 400 bad_request", () => {
    const cases: [string, readonly ("string" | "number" | "string?")[]][] = [
      ["not-json!!!", ["string", "string"]],
      [encode({ a: 1 }), ["string", "string"]],
      [encode(["only-one"]), ["string", "string"]],
      [encode(["a", "b", "c"]), ["string", "string"]],
      [encode([123, "id"]), ["string", "string"]],
      [encode(["123", "id"]), ["number", "string"]],
      [encode([null, "id"]), ["string", "string"]],
      [encode([null, "id"]), ["number", "string"]],
      [encode([{}, "id"]), ["string?", "string"]],
      [encode([123, "id"]), ["string?", "string"]],
    ];
    for (const [cursor, shape] of cases) {
      let caught: unknown;
      try {
        decodeCursor(cursor, shape);
      } catch (error) {
        caught = error;
      }
      expect(caught).toBeInstanceOf(ApiError);
      expect((caught as ApiError).status).toBe(400);
      expect((caught as ApiError).code).toBe("bad_request");
    }
  });

  it("round-trips nullable keys through toPage", () => {
    const page = toPage(
      [
        { endedOn: null, id: "a" },
        { endedOn: null, id: "b" },
      ],
      1,
      (row) => [row.endedOn, row.id],
    );
    expect(page.nextCursor).not.toBeNull();
    expect(
      decodeCursor(page.nextCursor as string, ["string?", "string"]),
    ).toEqual([null, "a"]);
  });
});
