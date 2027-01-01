import { beforeEach, expect, test, vi } from "vitest";
import { openFromPage } from "./open-from-page.ts";

const seen = vi.hoisted(() => ({ steps: [] as string[], hasPane: false }));
vi.mock("expo-router", () => ({
  router: { back: () => seen.steps.push("back") },
}));
vi.mock("../shell/chosen-book.ts", () => ({
  rootPath: { journal: "/journal" },
  isPaneShown: () => seen.hasPane,
  openBook: (from: string, id: string) =>
    seen.steps.push(`open ${id} from ${from}`),
}));

beforeEach(() => {
  seen.steps = [];
});

test("a book opens above the page, so that Back leads to the page", () => {
  seen.hasPane = false;
  openFromPage("b1");
  expect(seen.steps).toEqual(["open b1 from /journal"]);
});

test("the page gives way to the Journal where the book shows beside it", () => {
  seen.hasPane = true;
  openFromPage("b1");
  expect(seen.steps).toEqual(["back", "open b1 from /journal"]);
});
