import type { QueryClient } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Candidate } from "../books/queries";
import {
  askAgain,
  dropLookups,
  type FolderItem,
  importFolder,
  lookUp,
  pick,
  type Source,
  want,
} from "./folder-import";
import { lookedUp, picked } from "./lookups";
import { clearDraft, draftOf, type Run, setInDraft } from "./run-store";

const lookupIsbn = vi.hoisted(() => vi.fn());
vi.mock("../books/queries", () => ({
  lookupIsbn,
  bookQuery: (id: string) => ({ queryKey: [id] }),
}));

type Item = FolderItem & { book: Parameters<typeof lookedUp>[0]["book"] };
type Details = { coverUrl: string | null };

const item = (key: string): Item => ({
  key,
  book: {
    title: key,
    authors: ["Ada"],
    isbns: [],
    description: null,
    publishedYear: null,
    language: null,
    genreId: null,
    series: null,
  },
  proposal: "new",
  bookId: null,
  matches: [],
  problem: null,
});

const nothing = {
  foundBy: null,
  match: null,
  candidates: [],
  doubtfulIsbns: [],
};

function source(overrides: Partial<Source<Item, Details>> = {}) {
  return {
    kind: "ebooks",
    queryKey: ["batch"],
    ask: vi.fn(async () => nothing),
    lookedUp: (own: Item, answer) =>
      lookedUp<Candidate>({ ...own, coverUrl: null }, answer),
    picked: (own: Item, candidate, full, candidates) =>
      picked<Candidate>(
        { ...own, coverUrl: null },
        candidate,
        full,
        candidates,
      ),
    formatsOf: () => ["epub"],
    asksUnasked: () => true,
    send: vi.fn(async ({ key }) => ({ key, bookId: `id-${key}`, error: null })),
    ...overrides,
  } satisfies Source<Item, Details>;
}

const queryClient = {
  fetchQuery: async () => null,
} as unknown as QueryClient;

async function run(
  from: Source<Item, Details>,
  items: Item[],
  isStopped: () => boolean = () => false,
  folder: Item[] = items,
) {
  const runs: Run[] = [];
  await importFolder(
    from,
    items,
    queryClient,
    (report) => runs.push(report),
    isStopped,
    folder,
  );
  const last = runs.at(-1);
  if (!last || last.state === "choosing") throw new Error("no run");
  return last;
}

const unsure = { state: "unsure", details: {}, candidates: [] } as never;

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
  dropLookups("ebooks");
  clearDraft("ebooks");
});

describe("importFolder", () => {
  it("does not count what did not arrive as taken", async () => {
    let sent = 0;
    const from = source({
      send: vi.fn(async ({ key }) => {
        sent += 1;
        return { key, bookId: null, error: { code: "isbn_taken" } };
      }),
    });
    const end = await run(from, [item("a"), item("b")], () => sent === 1);
    expect(end.state).toBe("stopped");
    expect([...end.taken]).toEqual([]);
  });

  it("leaves what was under way when the answer is lost", async () => {
    const from = source({
      send: vi.fn(async ({ key }) => {
        if (key === "b") throw new Error("offline");
        return { key, bookId: "1", error: null };
      }),
    });
    const end = await run(from, [item("a"), item("b"), item("c")]);
    expect([...end.taken]).toEqual(["a"]);
  });

  it("counts what still needs a decision", async () => {
    const from = source({
      send: vi.fn(async ({ key }) => {
        setInDraft("ebooks", "lookups", "b", unsure);
        return { key, bookId: "1", error: null };
      }),
    });
    const items = [item("a"), item("b")];
    const other = {
      ...item("c"),
      problem: { code: "format_exists", message: "" },
    };
    const end = await run(from, items, () => false, [...items, other]);
    expect(end.added).toBe(1);
    expect(end.undecided).toBe(2);
  });

  it("sends no details for a book that was not looked up in time", async () => {
    const from = source({ ask: () => new Promise(() => {}) });
    void lookUp(from, item("a"));
    const done = run(from, [item("a")]);
    await vi.advanceTimersByTimeAsync(10_000);
    await done;
    expect(from.send).toHaveBeenCalledWith(
      { key: "a", action: "new" },
      expect.anything(),
    );
  });

  it("waits for a picked edition and says so when it does not come", async () => {
    lookupIsbn.mockReturnValue(new Promise(() => {}));
    const from = source();
    const candidate = {
      isbn13: "9780000000002",
      title: "a",
      authors: [],
      matches: [],
    } as unknown as Candidate;
    void pick(from, item("a"), candidate, [candidate]);
    const done = run(from, [item("a")]);
    await vi.advanceTimersByTimeAsync(10_000);
    const end = await done;
    expect(from.send).not.toHaveBeenCalled();
    expect(end.failures).toMatchObject([
      { key: "a", problem: { code: "edition_unanswered" } },
    ]);
  });

  it("forgets a lookup that answers after its book arrived", async () => {
    const answer = Promise.withResolvers<typeof nothing>();
    const from = source({ ask: () => answer.promise });
    const looked = lookUp(from, item("a"));
    const done = run(from, [item("a")]);
    await vi.advanceTimersByTimeAsync(10_000);
    await done;
    answer.resolve(nothing);
    await looked;
    expect(draftOf("ebooks").lookups.has("a")).toBe(false);
    want(from, [item("a")]);
    await vi.advanceTimersByTimeAsync(0);
    expect(draftOf("ebooks").lookups.has("a")).toBe(true);
  });
});

describe("want", () => {
  it("stays given up until asked again", async () => {
    const from = source({
      ask: vi.fn(async () => {
        throw new Error("offline");
      }),
    });
    const items = ["a", "b", "c", "d"].map(item);
    want(from, items);
    await vi.advanceTimersByTimeAsync(0);
    want(from, items);
    await vi.advanceTimersByTimeAsync(0);
    expect(from.ask).toHaveBeenCalledTimes(3);
    expect(draftOf("ebooks").gaveUp).toBe(true);
    askAgain("ebooks");
    want(from, items);
    await vi.advanceTimersByTimeAsync(0);
    expect(from.ask).toHaveBeenCalledTimes(6);
  });
});
