import { expect, test } from "vitest";
import { bookHref } from "./book-href.ts";

test("a book opens in the stack it was opened from", () => {
  expect(bookHref("/more/household", "b1").pathname).toBe(
    "/more/household/books/[id]",
  );
  expect(bookHref("/more/household/books/b2", "b1").pathname).toBe(
    "/more/household/books/[id]",
  );
  expect(bookHref("/loans", "b1").pathname).toBe("/loans/books/[id]");
  expect(bookHref("/", "b1").pathname).toBe("/books/[id]");
});
