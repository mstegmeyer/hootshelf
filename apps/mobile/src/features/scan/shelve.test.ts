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
    expect(await sendEntry({ ...dune, candidate: null }, via)).toBeNull();
    expect(via.add).not.toHaveBeenCalled();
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
