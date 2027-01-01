import { expect, test, vi } from "vitest";
import { stillBorrowing } from "./borrowing.ts";

vi.mock("expo-router", () => ({ router: {} }));
vi.mock("../session/session.ts", () => ({ onSessionReset: () => {} }));

test("holds on Find and under the card and other sheets", () => {
  for (const path of ["/find", "/find/books/a", "/add-book", "/pick"]) {
    expect(stillBorrowing(2, 2, path)).toBe(true);
  }
});

test("goes when another tab is chosen", () => {
  for (const path of ["/", "/library", "/people", "/journal/want"]) {
    expect(stillBorrowing(2, 2, path)).toBe(false);
  }
});

test("goes once a book was added after it arrived, not for earlier ones", () => {
  expect(stillBorrowing(2, 3, "/add-book")).toBe(false);
});
