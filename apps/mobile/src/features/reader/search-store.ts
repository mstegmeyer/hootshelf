export type Hit = {
  locator: string;
  fraction: number | null;
  chapter: string | null;
  before: string;
  match: string;
  after: string;
};

export type HitPage = {
  hits: Hit[];
  more: boolean;
  total: number | null;
  supported: boolean;
};

export type ReaderSearch = {
  query: string;
  hits: Hit[];
  more: boolean;
  total: number | null;
  supported: boolean;
  busy: boolean;
};

/** The number of results when it is the whole number: the engine's total, else the hits once no more can be loaded. */
export function resultCount(search: ReaderSearch): number | null {
  if (search.total !== null) return search.total;
  return search.more ? null : search.hits.length;
}

/** A native search may reject, also when it was cancelled; the answer of a replaced search counts for nothing. */
async function askEngine(
  ask: (() => Promise<HitPage>) | null,
): Promise<HitPage | null> {
  try {
    return (await ask?.()) ?? null;
  } catch {
    return null;
  }
}

export type SearchEngine = {
  search(query: string): Promise<HitPage>;
  searchMore(): Promise<HitPage>;
  cancelSearch(): void;
};

function withAnswer(page: HitPage, previous: Hit[]): Partial<ReaderSearch> {
  return {
    hits: [...previous, ...page.hits],
    more: page.more,
    total: page.total,
    supported: page.supported,
    busy: false,
  };
}

/** The reader's search: one at a time, answers of an older search are dropped. */
export function createSearchStore(
  engine: () => SearchEngine | null,
  publish: (search: ReaderSearch | null) => void,
) {
  let current: ReaderSearch | null = null;
  let latest = 0;

  const set = (next: ReaderSearch | null) => {
    current = next;
    publish(next);
  };

  return {
    /** Starts a search; a blank query clears it. */
    async search(query: string): Promise<void> {
      const trimmed = query.trim();
      const mine = ++latest;
      engine()?.cancelSearch();
      if (!trimmed) {
        set(null);
        return;
      }
      set({
        query: trimmed,
        hits: [],
        more: false,
        total: null,
        supported: true,
        busy: true,
      });
      const found = engine();
      const page = await askEngine(found && (() => found.search(trimmed)));
      if (mine !== latest || !current) return;
      set(
        page
          ? { ...current, ...withAnswer(page, []) }
          : { ...current, supported: false, busy: false },
      );
    },

    /** Fetches the next page of hits, one request at a time. */
    async more(): Promise<void> {
      const before = current;
      if (!before || before.busy || !before.more) return;
      const mine = latest;
      set({ ...before, busy: true });
      const found = engine();
      const page = await askEngine(found && (() => found.searchMore()));
      if (mine !== latest || !current) return;
      set(
        page
          ? { ...current, ...withAnswer(page, before.hits) }
          : { ...current, busy: false, more: false },
      );
    },

    /** Forgets the search without telling the engine; for a reader opening or closing. */
    reset() {
      latest += 1;
      current = null;
      publish(null);
    },
  };
}
