import { describe, expect, test, vi } from "vitest";
import { addOnce, forgetAdding } from "../add/adding.ts";
import type { Added } from "../add/take-back.ts";
import type { Candidate } from "../books/add-book-flow.ts";
import type { PileEntry } from "./pile-rules.ts";
import {
  createLookups,
  sendEntry,
  shelve,
  stopShelving,
  undoPile,
} from "./shelve.ts";

const candidate = (title: string, matches: unknown[] = []) =>
  ({ title, authors: [], isbn13: title, matches }) as unknown as Candidate;

const entry = (seq: number, title: string): PileEntry => ({
  seq,
  isbn13: title,
  destination: { kind: "library", locationId: "shelf", format: null },
  candidate: candidate(title),
});

const added = (title: string): Added => ({
  bookId: title,
  title,
  newBook: true,
  copyIds: [],
  files: [],
});

const owned = {
  book: { id: "b", title: "Dune" },
  reason: "isbn",
  copies: [{ id: "c" }],
  files: [],
  borrowed: null,
  reading: null,
};

const dune = entry(1, "Dune");
const emma = entry(2, "Emma");
const circe = entry(3, "Circe");

describe("shelve", () => {
  test("adds one after the other and keeps what failed on the pile", async () => {
    let busy = false;
    const send = vi.fn(async ({ isbn13 }: PileEntry) => {
      expect(busy).toBe(false);
      busy = true;
      await Promise.resolve();
      busy = false;
      if (isbn13 === "Emma") throw new Error("no");
      return added(isbn13);
    });
    const left = vi.fn();

    const result = await shelve([dune, emma, circe], send, left);

    expect(result.added.map((a) => a.title)).toEqual(["Dune", "Circe"]);
    expect(result.failed.map(({ seq }) => seq)).toEqual([emma.seq]);
    expect(left.mock.calls).toEqual([[dune.seq], [circe.seq]]);
    expect(send).toHaveBeenCalledTimes(3);
  });

  test("a book the server has already leaves the pile and is counted apart", async () => {
    const left = vi.fn();
    const result = await shelve([dune], async () => null, left);
    expect(result).toMatchObject({ added: [], already: 1 });
    expect(left).toHaveBeenCalledWith(dune.seq);
  });

  test("leaves out what is gone from the list by the time it is its turn", async () => {
    let listed = true;
    const send = vi.fn(async ({ isbn13 }: PileEntry) => {
      listed = false;
      return added(isbn13);
    });
    const left = vi.fn();

    const result = await shelve(
      [dune, emma],
      send,
      left,
      (entry) => entry.seq === dune.seq || listed,
    );

    expect(send).toHaveBeenCalledTimes(1);
    expect(left.mock.calls).toEqual([[dune.seq]]);
    expect(result.failed).toEqual([]);
  });

  test("signing out stops before the next one and leaves the list alone", async () => {
    const left = vi.fn();
    const send = vi.fn(async () => {
      stopShelving();
      return added("Dune");
    });
    await shelve([dune, emma], send, left);
    expect(send).toHaveBeenCalledTimes(1);
    expect(left).not.toHaveBeenCalled();
  });
});

describe("sendEntry", () => {
  const way = (found = candidate("Dune")) => ({
    lookup: vi.fn(async () => found),
    add: vi.fn(async () => added("Dune")),
    copied: async () => {},
  });

  test("looks an entry without an answer up first", async () => {
    forgetAdding();
    const via = way();
    await sendEntry({ ...dune, candidate: null }, via);
    expect(via.lookup).toHaveBeenCalledWith("Dune");
    expect(via.add).toHaveBeenCalledTimes(1);
  });

  test("does not add what the household has, as after a lost answer", async () => {
    forgetAdding();
    const via = way(candidate("Dune", [owned]));
    const mine = {
      ...dune,
      destination: { ...dune.destination, pile: true },
      candidate: null,
    };
    expect(await sendEntry(mine, via)).toBeNull();
    expect(via.add).not.toHaveBeenCalled();
  });

  test("keeps what others kept for later and the household has", async () => {
    forgetAdding();
    const via = way(candidate("Dune", [owned]));
    await expect(sendEntry({ ...dune, candidate: null }, via)).rejects.toThrow(
      "yours",
    );
    expect(via.add).not.toHaveBeenCalled();
  });

  test("notes how often the household had it before it sends", async () => {
    forgetAdding();
    const order: string[] = [];
    const via = {
      ...way(),
      mark: vi.fn((_seq: number, had: number) => order.push(`had ${had}`)),
      add: vi.fn(async () => {
        order.push("add");
        return added("Dune");
      }),
    };
    await sendEntry(dune, via);
    expect(order).toEqual(["had 0", "add"]);
  });

  test("adds one more copy where that was asked for", async () => {
    forgetAdding();
    const via = way();
    await sendEntry(
      {
        ...dune,
        destination: { ...dune.destination, had: 1 },
        candidate: candidate("Dune", [owned]),
      },
      via,
    );
    expect(via.add).toHaveBeenCalledTimes(1);
  });

  test("does not send a book a second time that the card is sending", async () => {
    forgetAdding();
    let done = () => {};
    const card = addOnce(
      "Dune",
      () =>
        new Promise<Added>((resolve) => {
          done = () => resolve(added("Dune"));
        }),
      async () => {},
    );
    const via = way();
    const sent = sendEntry(dune, via);
    done();
    expect(await sent).toBeNull();
    expect(via.add).not.toHaveBeenCalled();
    await card;
  });

  test("asks which book it is before it adds", async () => {
    forgetAdding();
    const via = way();
    const other = {
      ...owned,
      reason: "title",
      book: { id: "o", title: "Dun" },
    };
    await expect(
      sendEntry({ ...dune, candidate: candidate("Dune", [other]) }, via),
    ).rejects.toThrow("edition");
    expect(via.add).not.toHaveBeenCalled();
  });
});

test("taking a pile back counts what stayed, refused ones too", async () => {
  const stayed = await undoPile(
    [added("Dune"), added("Emma"), added("Circe")],
    async ({ title }) => {
      if (title === "Emma") throw new Error("offline");
      return title === "Dune" ? "kept" : "gone";
    },
  );
  expect(stayed).toBe(2);
});

test("looks two up at a time and asks each once", async () => {
  const open = new Map<string, (title: string) => void>();
  const look = vi.fn(
    (isbn: string) => new Promise<string>((resolve) => open.set(isbn, resolve)),
  );
  const lookups = createLookups(look);
  for (const key of ["a", "b", "c", "a"]) lookups.ask(key, key);
  expect(look.mock.calls.map(([isbn]) => isbn)).toEqual(["a", "b"]);

  open.get("a")?.("A");
  await new Promise((resolve) => setTimeout(resolve));
  expect(look).toHaveBeenCalledTimes(3);
  expect(lookups.get("a")).toEqual({ found: "A" });
});

test("asks a failed lookup again, but not what no catalogue knows", async () => {
  const look = vi.fn(async (isbn: string) => {
    throw new Error(isbn);
  });
  const lookups = createLookups<string>(look);
  lookups.ask("a", "unknown");
  lookups.ask("b", "down");
  await new Promise((resolve) => setTimeout(resolve));

  lookups.retry((error) => error.message === "unknown");

  expect(lookups.get("a")).toBeDefined();
  expect(lookups.get("b")).toBeUndefined();
});
