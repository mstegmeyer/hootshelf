import { expect, test } from "vitest";
import {
  answerJustLooking,
  offersToStart,
  seeLastPage,
} from "./reader-question.ts";
import { book, type LocalDb, reading } from "./schema.ts";
import { wipe } from "./sync.ts";
import { localCopy } from "./test/fixture.ts";

const me = "me";

const addBook = (db: LocalDb, id: string) =>
  db
    .insert(book)
    .values({
      id,
      title: id,
      authors: [],
      narrators: [],
      sortAs: id,
      foldedTitle: id,
      foldedSortKey: id,
      foldedSearchText: id,
      sources: [],
      createdAt: 0,
    })
    .run();

const addReading = (
  db: LocalDb,
  id: string,
  bookId: string,
  status: "want" | "reading" | "read" | "abandoned",
  createdAt: number,
  userId = me,
) =>
  db
    .insert(reading)
    .values({
      id,
      userId,
      bookId,
      status,
      startedOn: null,
      endedOn: null,
      createdAt,
    })
    .run();

test("offers to start a book without a read-through or on the list", () => {
  const db = localCopy();
  addBook(db, "Dune");
  expect(offersToStart(db, me, "Dune")).toBe(true);
  addReading(db, "r1", "Dune", "want", 1);
  expect(offersToStart(db, me, "Dune")).toBe(true);
});

test("offers nothing for a book read, being read or abandoned", () => {
  const db = localCopy();
  for (const status of ["reading", "read", "abandoned"] as const) {
    addBook(db, status);
    addReading(db, `r-${status}`, status, status, 1);
    expect(offersToStart(db, me, status)).toBe(false);
  }
});

test("remembers Just looking per book until its status changes", () => {
  const db = localCopy();
  addBook(db, "Dune");
  addBook(db, "Momo");
  answerJustLooking(db, me, "Dune");
  expect([
    offersToStart(db, me, "Dune"),
    offersToStart(db, me, "Momo"),
  ]).toEqual([false, true]);
  addReading(db, "r1", "Dune", "want", 1);
  expect(offersToStart(db, me, "Dune")).toBe(true);
  answerJustLooking(db, me, "Dune");
  expect(offersToStart(db, me, "Dune")).toBe(false);
});

test("looks only at the signed-in person's reading", () => {
  const db = localCopy();
  addBook(db, "Dune");
  addReading(db, "r1", "Dune", "reading", 1, "ben");
  expect(offersToStart(db, me, "Dune")).toBe(true);
});

test("offers nothing for a book that is not in the copy", () => {
  expect(offersToStart(localCopy(), me, "Dune")).toBe(false);
});

test("forgets the answers when signing out", () => {
  const db = localCopy();
  addBook(db, "Dune");
  answerJustLooking(db, me, "Dune");
  wipe(db);
  addBook(db, "Dune");
  expect(offersToStart(db, me, "Dune")).toBe(true);
});

test("offers to finish once for each read-through", () => {
  const db = localCopy();
  addBook(db, "Dune");
  expect(seeLastPage(db, me, "Dune")).toBe(false);
  addReading(db, "r1", "Dune", "reading", 1);
  expect(seeLastPage(db, me, "Dune")).toBe(true);
  expect(seeLastPage(db, me, "Dune")).toBe(false);
  addReading(db, "r2", "Dune", "reading", 2);
  expect(seeLastPage(db, me, "Dune")).toBe(true);
});
