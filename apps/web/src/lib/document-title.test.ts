import { afterEach, beforeEach, expect, it } from "vitest";
import { applyDocumentTitle } from "./document-title";

// The tests run in Node, so the document is a stand-in with only a title.
beforeEach(() => {
  Object.assign(globalThis, { document: { title: "Hootshelf" } });
});

afterEach(() => {
  Reflect.deleteProperty(globalThis, "document");
});

const currentTitle = () =>
  (globalThis as { document: Document }).document.title;

it("sets the title and restores the one it replaced", () => {
  const restore = applyDocumentTitle("Library · Hootshelf");
  expect(currentTitle()).toBe("Library · Hootshelf");
  restore();
  expect(currentTitle()).toBe("Hootshelf");
});

it("restores the title that was there before, when titles are nested", () => {
  const restoreLibrary = applyDocumentTitle("Library · Hootshelf");
  const restoreBook = applyDocumentTitle("Dune · Hootshelf");
  expect(currentTitle()).toBe("Dune · Hootshelf");
  restoreBook();
  expect(currentTitle()).toBe("Library · Hootshelf");
  restoreLibrary();
  expect(currentTitle()).toBe("Hootshelf");
});
