import { describe, expect, test } from "vitest";
import { demoOf } from "./demo.ts";

describe("demoOf", () => {
  test("reads the demo accounts", () => {
    const demo = {
      password: "hootshelf",
      accounts: [{ name: "Ben", email: "ben@example.com", role: "member" }],
    };
    expect(demoOf({ demo })).toEqual(demo);
  });

  test("ignores a server without a demo", () => {
    expect(demoOf({ setupRequired: false })).toBeUndefined();
  });

  test("ignores a malformed demo", () => {
    expect(demoOf({ demo: { accounts: "x" } })).toBeUndefined();
  });
});
