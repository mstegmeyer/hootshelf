import { whereItStands } from "@hootshelf/core";
import { describe, expect, test, vi } from "vitest";
import { removeBooks } from "../../data/queue.ts";
import { setup } from "../../data/test/queue-setup.ts";
import {
  addFileOnce,
  addOnce,
  bookKey,
  cardStanding,
  forgetAdding,
  isAdding,
  madeSince,
  sameFirst,
  withMade,
} from "./adding.ts";

const found = {
  isbn13: null,
  title: "Momo",
  authors: [] as string[],
  matches: [],
};

const later = () => {
  let done = () => {};
  const promise = new Promise<void>((resolve) => {
    done = resolve;
  });
  return { promise, done };
};

describe("a book being added", () => {
  test("is sent once until the copy has it", async () => {
    forgetAdding();
    const copied = later();
    const send = vi.fn(async () => ({ bookId: "a" }));
    const first = addOnce("key", send, () => copied.promise);
    const second = addOnce("key", send, () => copied.promise);
    expect(await second).toEqual(await first);
    expect(send).toHaveBeenCalledTimes(1);
    expect(isAdding("key")).toBe(true);
    copied.done();
    await copied.promise;
    expect(isAdding("key")).toBe(false);
    expect(madeSince(0)).toEqual(["a"]);
  });

  test("gets a file once it is there, not a second book", async () => {
    forgetAdding();
    const h = await setup();
    const sent = later();
    const plain = addOnce(
      bookKey(found),
      async () => {
        await sent.promise;
        return { bookId: h.books.momo };
      },
      async () => {},
    );
    const send = vi.fn(async () => ({ bookId: h.books.momo }));
    const file = addFileOnce(
      h.db,
      h.admin.id,
      found,
      "f",
      send,
      async () => {},
    );
    expect(send).not.toHaveBeenCalled();
    sent.done();
    await plain;
    await file;
    expect(send).toHaveBeenCalledWith(
      expect.objectContaining({
        book: expect.objectContaining({ id: h.books.momo }),
      }),
    );
  });

  test("with a file is what a plain add of it waits for", async () => {
    forgetAdding();
    const h = await setup();
    const copied = later();
    const send = vi.fn(async () => ({ bookId: "a" }));
    await addFileOnce(h.db, h.admin.id, found, "f", send, () => copied.promise);
    expect(send).toHaveBeenCalledWith(undefined);
    expect(isAdding(bookKey(found))).toBe(true);
    copied.done();
    await vi.waitFor(() => expect(isAdding(bookKey(found))).toBe(false));
    expect(madeSince(0)).toEqual(["a"]);
  });

  test("can be tried again after it failed", async () => {
    forgetAdding();
    await expect(
      addOnce(
        "key",
        () => Promise.reject(new Error("no")),
        async () => {},
      ),
    ).rejects.toThrow("no");
    expect(isAdding("key")).toBe(false);
  });

  test("is known by its ISBN, else by title and authors", () => {
    expect(bookKey({ ...found, isbn13: "978" })).toBe("978");
    expect(bookKey(found)).toBe(bookKey({ ...found, title: "MOMO" }));
    expect(bookKey(found)).not.toBe(bookKey({ ...found, authors: ["Ende"] }));
  });

  test("stands where the add put it, and no longer once taken back", async () => {
    forgetAdding();
    const h = await setup();
    expect(withMade(h.db, h.admin.id, found)).toBe(found);
    await addOnce(
      bookKey(found),
      async () => ({ bookId: h.books.momo }),
      async () => {},
    );
    await vi.waitFor(() => expect(isAdding(bookKey(found))).toBe(false));
    const after = withMade(h.db, h.admin.id, found);
    expect(whereItStands(after.matches)).toMatchObject({ text: "here" });
    removeBooks(h.db, h.actor, { bookIds: [h.books.momo] });
    expect(withMade(h.db, h.admin.id, after).matches).toEqual([]);
  });
});

test("'another book' says nothing of where the first one stands", () => {
  const yours = {
    book: { id: "a" },
    copies: [{ location: null, loan: null }],
    files: [],
    borrowed: null,
  };
  expect(cardStanding(undefined, null, [yours])).toMatchObject({ bookId: "a" });
  expect(cardStanding(null, null, [yours])).toBeNull();
});

test("the books a shelf check misses are offered first", () => {
  const match = (id: string) => ({ book: { id } });
  const matches = [match("a"), match("b"), match("c")];
  expect(sameFirst(matches.slice(0, 1), matches, ["c"])).toEqual({
    same: [match("c")],
    choices: [match("c"), match("a")],
  });
  expect(sameFirst(matches, matches, [])).toEqual({
    same: [],
    choices: matches,
  });
});
