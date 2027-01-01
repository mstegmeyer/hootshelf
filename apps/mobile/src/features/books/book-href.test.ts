import { expect, test, vi } from "vitest";
import { type BookTab, rootPath, tabOfPath } from "../shell/chosen-book.ts";
import { bookHref } from "./book-href.ts";

vi.mock("expo-router", () => ({ router: {} }));
vi.mock("../session/session.ts", () => ({ onSessionReset: () => {} }));

test("a book opens in the stack it was opened from", () => {
  expect(bookHref("/more/household", "b1").pathname).toBe(
    "/more/household/books/[id]",
  );
  expect(bookHref("/more/household/books/b2", "b1").pathname).toBe(
    "/more/household/books/[id]",
  );
  expect(bookHref("/loans", "b1").pathname).toBe("/loans/books/[id]");
  expect(bookHref("/journal", "b1").pathname).toBe("/journal/books/[id]");
  expect(bookHref("/journal/want", "b1").pathname).toBe("/journal/books/[id]");
  expect(bookHref("/", "b1").pathname).toBe("/books/[id]");
});

test("the tab of a path is the one whose stack its books open in", () => {
  expect(tabOfPath("/journal/books/b2")).toBe("journal");
  expect(tabOfPath("/books/b2")).toBe("library");
  for (const tab of Object.keys(rootPath) as BookTab[]) {
    const { pathname } = bookHref(rootPath[tab], "b1");
    expect(pathname).toBe(`${rootPath[tab].replace(/\/$/, "")}/books/[id]`);
    expect(tabOfPath(rootPath[tab])).toBe(tab);
    expect(tabOfPath(pathname)).toBe(tab);
  }
});
