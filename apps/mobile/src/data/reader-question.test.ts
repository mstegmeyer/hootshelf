import { eq } from "drizzle-orm";
import { expect, test } from "vitest";
import { answerJustLooking, readerQuestion } from "./reader-question.ts";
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

test("asks to start a book without a read-through or on the list", () => {
  const db = localCopy();
  addBook(db, "Dune");
  expect(readerQuestion(db, me, "Dune")).toBe("start");
  addReading(db, "r1", "Dune", "want", 1);
  expect(readerQuestion(db, me, "Dune")).toBe("start");
});

test("asks nothing while the book is being read", () => {
  const db = localCopy();
  addBook(db, "Dune");
  addReading(db, "r1", "Dune", "reading", 1);
  expect(readerQuestion(db, me, "Dune")).toBe(null);
});

test("asks to read a finished book again and to pick an abandoned one up", () => {
  const db = localCopy();
  addBook(db, "Dune");
  addBook(db, "Momo");
  addReading(db, "r1", "Dune", "read", 1);
  addReading(db, "r2", "Momo", "abandoned", 1);
  expect([
    readerQuestion(db, me, "Dune"),
    readerQuestion(db, me, "Momo"),
  ]).toEqual(["again", "pickUp"]);
});

test("asks once per book and read-through state", () => {
  const db = localCopy();
  addBook(db, "Dune");
  addBook(db, "Momo");
  answerJustLooking(db, me, "Dune");
  expect([
    readerQuestion(db, me, "Dune"),
    readerQuestion(db, me, "Momo"),
  ]).toEqual([null, "start"]);
  addReading(db, "r1", "Dune", "want", 1);
  expect(readerQuestion(db, me, "Dune")).toBe("start");
  answerJustLooking(db, me, "Dune");
  db.update(reading).set({ status: "read" }).where(eq(reading.id, "r1")).run();
  expect(readerQuestion(db, me, "Dune")).toBe("again");
  answerJustLooking(db, me, "Dune");
  expect(readerQuestion(db, me, "Dune")).toBe(null);
  addReading(db, "r2", "Dune", "read", 2);
  expect(readerQuestion(db, me, "Dune")).toBe("again");
});

test("looks only at the signed-in person's reading", () => {
  const db = localCopy();
  addBook(db, "Dune");
  addReading(db, "r1", "Dune", "reading", 1, "ben");
  expect(readerQuestion(db, me, "Dune")).toBe("start");
});

test("asks nothing about a book that is not in the copy", () => {
  expect(readerQuestion(localCopy(), me, "Dune")).toBe(null);
});

test("forgets the answers when signing out", () => {
  const db = localCopy();
  addBook(db, "Dune");
  answerJustLooking(db, me, "Dune");
  wipe(db);
  addBook(db, "Dune");
  expect(readerQuestion(db, me, "Dune")).toBe("start");
});
