import { beforeEach, expect, test, vi } from "vitest";
import { openFromPage } from "./open-from-page.ts";

const seen = vi.hoisted(() => ({ steps: [] as string[], hasPane: false }));
vi.mock("expo-router", () => ({
  router: { back: () => seen.steps.push("back") },
}));
vi.mock("./chosen-book.ts", () => ({
  rootPath: { journal: "/journal", people: "/people" },
  isPaneShown: () => seen.hasPane,
  openBook: (from: string, id: string) =>
    seen.steps.push(`open ${id} from ${from}`),
}));

beforeEach(() => {
  seen.steps = [];
});

test("a book opens above the page, so that Back leads to the page", () => {
  seen.hasPane = false;
  openFromPage("people", "b1");
  expect(seen.steps).toEqual(["open b1 from /people"]);
});

test("the page gives way to the list where the book shows beside it", () => {
  seen.hasPane = true;
  openFromPage("people", "b1");
  expect(seen.steps).toEqual(["back", "open b1 from /people"]);
});
