import { expect, test, vi } from "vitest";
import {
  type BookTab,
  bookRoute,
  noteTab,
  rootPath,
  tabOfPath,
} from "../shell/chosen-book.ts";
import { bookHref } from "./book-href.ts";

vi.mock("expo-router", () => ({ router: {} }));
vi.mock("../session/session.ts", () => ({ onSessionReset: () => {} }));

test("a book opens in the stack it was opened from", () => {
  for (const from of [
    "/people",
    "/people/books/b2",
    "/people/contacts/c1",
    "/people/members/u1",
    "/people/wishlist",
  ]) {
    expect(bookHref(from, "b1").pathname).toBe("/people/books/[id]");
  }
  expect(bookHref("/journal", "b1").pathname).toBe("/journal/books/[id]");
  expect(bookHref("/journal/want", "b1").pathname).toBe("/journal/books/[id]");
  expect(bookHref("/library", "b1").pathname).toBe("/library/books/[id]");
  expect(bookHref("/find", "b1").pathname).toBe("/find/books/[id]");
  expect(bookHref("/", "b1").pathname).toBe("/books/[id]");
  expect(bookHref("/books/b2", "b1").pathname).toBe("/books/[id]");
});

test("the tab of a path is the one whose stack its books open in", () => {
  expect(tabOfPath("/journal/books/b2")).toBe("journal");
  expect(tabOfPath("/library/books/b2")).toBe("library");
  expect(tabOfPath("/")).toBe("today");
  expect(tabOfPath("/books/b2")).toBe("today");
  expect(tabOfPath("/people/contacts/c1")).toBe("people");
  expect(tabOfPath("/people/members/u1")).toBe("people");
  for (const tab of Object.keys(rootPath) as BookTab[]) {
    const { pathname } = bookHref(rootPath[tab], "b1");
    expect(pathname).toBe(`${rootPath[tab].replace(/\/$/, "")}/books/[id]`);
    expect(tabOfPath(rootPath[tab])).toBe(tab);
    expect(tabOfPath(pathname)).toBe(tab);
  }
});

test("only a book's page is one that can move beside the list", () => {
  expect(bookRoute("today").exec("/books/b1")?.[1]).toBe("b1");
  expect(bookRoute("people").exec("/people/books/b1")?.[1]).toBe("b1");
  expect(bookRoute("library").exec("/library/books/b1")?.[1]).toBe("b1");
  expect(bookRoute("people").exec("/people/contacts/c1")).toBeNull();
  expect(bookRoute("people").exec("/people/members/u1")).toBeNull();
  expect(bookRoute("people").exec("/people")).toBeNull();
});

test("a book opened from a sheet opens in the tab under it", () => {
  expect(tabOfPath("/edit-book")).toBe("library");
  noteTab("/journal/want");
  noteTab("/edit-book");
  expect(tabOfPath("/edit-book")).toBe("journal");
  noteTab("/");
  expect(tabOfPath("/reading-goal")).toBe("today");
  noteTab("/find");
  expect(tabOfPath("/add-book")).toBe("find");
});
