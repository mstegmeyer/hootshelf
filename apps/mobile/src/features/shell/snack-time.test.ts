import { expect, it } from "vitest";
import { snackMs } from "./snack-time.ts";

const action = { label: "Try again", onPress: () => {} };

it.each([
  ["a short message", { message: "Saved" }, 6_000],
  ["an error with a button", { message: "No.", action, tone: "error" }, 10_000],
  ["a message of 200 characters", { message: "x".repeat(200) }, 12_000],
  ["one that is much longer", { message: "x".repeat(900) }, 15_000],
  ["Undo", { message: "x".repeat(200), action, undoMs: 7_000 }, 7_000],
  [
    "an error whose button is on offer for less",
    { message: "No.", action, undoMs: 6_000, tone: "error" },
    10_000,
  ],
  [
    "an error whose button is on offer for longer",
    { message: "No.", action, undoMs: 30_000, tone: "error" },
    30_000,
  ],
] as const)("leaves %s long enough", (_, snack, expected) => {
  expect(snackMs(snack)).toBe(expected);
});
