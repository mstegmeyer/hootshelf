import { afterEach, expect, test, vi } from "vitest";
import { randomId } from "./random-id";

afterEach(() => vi.unstubAllGlobals());

test("makes version 4 UUIDs where crypto.randomUUID is missing", () => {
  const real = globalThis.crypto;
  // Plain http: no secure context, so only getRandomValues.
  vi.stubGlobal("crypto", {
    getRandomValues: real.getRandomValues.bind(real),
  });
  const ids = new Set(Array.from({ length: 200 }, randomId));
  expect(ids.size).toBe(200);
  for (const id of ids) {
    expect(id).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
    );
  }
});
