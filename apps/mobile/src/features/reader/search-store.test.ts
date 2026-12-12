import { describe, expect, it, vi } from "vitest";
import {
  createSearchStore,
  type Hit,
  type HitPage,
  type ReaderSearch,
  resultCount,
  type SearchEngine,
} from "./search-store.ts";

const hit = (match: string): Hit => ({
  locator: match,
  fraction: 0.5,
  chapter: null,
  before: "",
  match,
  after: "",
});
const page = (matches: string[], more = false): HitPage => ({
  hits: matches.map(hit),
  more,
  total: null,
  supported: true,
});

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function setup() {
  const searches: ReturnType<typeof deferred<HitPage>>[] = [];
  const mores: ReturnType<typeof deferred<HitPage>>[] = [];
  const engine: SearchEngine = {
    search: vi.fn(() => {
      const d = deferred<HitPage>();
      searches.push(d);
      return d.promise;
    }),
    searchMore: vi.fn(() => {
      const d = deferred<HitPage>();
      mores.push(d);
      return d.promise;
    }),
    cancelSearch: vi.fn(),
  };
  let state: ReaderSearch | null = null;
  const store = createSearchStore(
    () => engine,
    (next) => {
      state = next;
    },
  );
  return { store, engine, searches, mores, state: () => state };
}

describe("search store", () => {
  it("shows the hits of an answer", async () => {
    const { store, searches, state } = setup();
    const running = store.search("  tide ");
    expect(state()).toMatchObject({ query: "tide", busy: true, hits: [] });
    searches[0]?.resolve(page(["a", "b"], true));
    await running;
    expect(state()).toMatchObject({ busy: false, more: true });
    expect(state()?.hits).toHaveLength(2);
  });

  it("drops the late answer of a search that a new query replaced", async () => {
    const { store, searches, state } = setup();
    const first = store.search("one");
    const second = store.search("two");
    searches[1]?.resolve(page(["two"]));
    await second;
    searches[0]?.resolve(page(["one"]));
    await first;
    expect(state()?.query).toBe("two");
    expect(state()?.hits.map((h) => h.match)).toEqual(["two"]);
  });

  it("clears and cancels on a blank query, and drops the answer", async () => {
    const { store, engine, searches, state } = setup();
    const running = store.search("one");
    await store.search("   ");
    expect(state()).toBeNull();
    expect(engine.cancelSearch).toHaveBeenCalledTimes(2);
    searches[0]?.resolve(page(["one"]));
    await running;
    expect(state()).toBeNull();
  });

  it("drops the answer when the reader closes", async () => {
    const { store, searches, state } = setup();
    const running = store.search("one");
    store.reset();
    searches[0]?.resolve(page(["one"]));
    await running;
    expect(state()).toBeNull();
  });

  it("does not fetch more during a search or without more", async () => {
    const { store, engine, searches } = setup();
    const running = store.search("one");
    await store.more();
    expect(engine.searchMore).not.toHaveBeenCalled();
    searches[0]?.resolve(page(["a"], false));
    await running;
    await store.more();
    expect(engine.searchMore).not.toHaveBeenCalled();
  });

  it("appends more hits, one request at a time", async () => {
    const { store, engine, searches, mores, state } = setup();
    const running = store.search("one");
    searches[0]?.resolve(page(["a"], true));
    await running;
    const first = store.more();
    await store.more();
    expect(engine.searchMore).toHaveBeenCalledTimes(1);
    mores[0]?.resolve(page(["b"], false));
    await first;
    expect(state()?.hits.map((h) => h.match)).toEqual(["a", "b"]);
    expect(state()).toMatchObject({ busy: false, more: false });
  });

  it("ends a rejected search as one that cannot be searched", async () => {
    const { store, searches, state } = setup();
    const running = store.search("one");
    searches[0]?.reject(new Error("failed"));
    await running;
    expect(state()).toMatchObject({ busy: false, supported: false, hits: [] });
  });

  it("keeps the hits of a rejected more and lets it be tried again", async () => {
    const { store, engine, searches, mores, state } = setup();
    const running = store.search("one");
    searches[0]?.resolve(page(["a"], true));
    await running;
    const failing = store.more();
    mores[0]?.reject(new Error("failed"));
    await failing;
    expect(state()).toMatchObject({ busy: false, more: true, supported: true });
    expect(state()?.hits).toHaveLength(1);
    const again = store.more();
    expect(engine.searchMore).toHaveBeenCalledTimes(2);
    mores[1]?.resolve(page(["b"]));
    await again;
    expect(state()?.hits).toHaveLength(2);
  });

  it("ignores the rejection of a cancelled search", async () => {
    const { store, searches, state } = setup();
    const first = store.search("one");
    const second = store.search("two");
    searches[1]?.resolve(page(["two"]));
    await second;
    searches[0]?.reject(new Error("cancelled"));
    await first;
    expect(state()).toMatchObject({ query: "two", supported: true });
    expect(state()?.hits).toHaveLength(1);
  });

  it("ends an answerless search with busy false", async () => {
    const { store, searches, state } = setup();
    const running = store.search("one");
    searches[0]?.resolve(undefined as unknown as HitPage);
    await running;
    expect(state()).toMatchObject({ busy: false, supported: false });
  });
});

describe("result count", () => {
  const search = (change: Partial<ReaderSearch>): ReaderSearch => ({
    query: "q",
    hits: [hit("a"), hit("b")],
    more: false,
    total: null,
    supported: true,
    busy: false,
    ...change,
  });

  it("is the engine's total when it gives one", () => {
    expect(resultCount(search({ total: 7, more: true }))).toBe(7);
  });

  it("is the number of hits once no more can be loaded", () => {
    expect(resultCount(search({}))).toBe(2);
  });

  it("is unknown while more can be loaded and no total is known", () => {
    expect(resultCount(search({ more: true }))).toBeNull();
  });
});
