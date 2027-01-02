import { createHeldStore, maxBookBatch } from "@hootshelf/core";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { browserClock } from "../../lib/browser-clock";
import { joinWaiting } from "./hold-together";
import { heldBook, type Removable } from "./removal";

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

const setup = () => {
  const deletions = createHeldStore(browserClock);
  const sent: number[] = [];
  let made = 0;
  const some = (count: number): Removable[] =>
    Array.from({ length: count }, () => {
      made += 1;
      const book = { id: `${made}`, title: `Book ${made}`, copyIds: [] };
      return { ...book, files: [], ebook: false, audiobook: false };
    });
  const remove = (removed: Removable[]) => {
    const books = joinWaiting(deletions, removed);
    deletions.hold({
      keys: books.map((book) => heldBook(book.id)),
      send: async () => sent.push(books.length),
      failed: vi.fn(),
    });
  };
  return { deletions, sent, some, remove };
};

it("removes books together as long as one request takes them all", async () => {
  const { deletions, sent, some, remove } = setup();
  remove(some(maxBookBatch - 1));
  await vi.advanceTimersByTimeAsync(9_000);
  remove(some(1));
  await vi.advanceTimersByTimeAsync(9_000);
  expect(sent).toEqual([]);
  await vi.advanceTimersByTimeAsync(1_000);
  expect(sent).toEqual([maxBookBatch]);
  expect(deletions.keys().size).toBe(0);
});

it("sends the earlier books when one request cannot take the next ones too", async () => {
  const { deletions, sent, some, remove } = setup();
  remove(some(maxBookBatch));
  const [book] = some(1) as [Removable];
  remove([book]);
  await vi.advanceTimersByTimeAsync(0);
  expect(sent).toEqual([maxBookBatch]);
  expect([...deletions.keys()]).toEqual([heldBook(book.id)]);
  deletions.undo(heldBook(book.id));
  await vi.advanceTimersByTimeAsync(20_000);
  expect(sent).toEqual([maxBookBatch]);
});
