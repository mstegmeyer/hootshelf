import { QueryClient, type QueryKey } from "@tanstack/react-query";
import { describe, expect, it, vi } from "vitest";
import {
  type InvalidationGroup,
  invalidate,
  invalidateHeld,
  invalidations,
  queryKeys,
} from "./query-keys";

const startsWith = (key: QueryKey, prefix: QueryKey) =>
  prefix.every((segment, index) => Object.is(key[index], segment));

describe("queryKeys prefixes", () => {
  const features: Array<{ root: QueryKey; queries: QueryKey[] }> = [
    {
      root: queryKeys.library.all,
      queries: [
        queryKeys.library.books({ q: "dune" }),
        queryKeys.library.summary(),
        queryKeys.library.lendable("dune"),
        queryKeys.library.lines({ q: "dune", limit: "3" }),
      ],
    },
    {
      root: queryKeys.books.all,
      queries: [queryKeys.books.detail("book-1")],
    },
    {
      root: queryKeys.audiobooks.all,
      queries: [queryKeys.audiobooks.detail("file-1")],
    },
    {
      root: queryKeys.files.all,
      queries: [queryKeys.files.transcript("file-1")],
    },
    {
      root: queryKeys.reading.all,
      queries: [
        queryKeys.reading.book("book-1"),
        queryKeys.reading.household("book-1"),
        queryKeys.reading.current(),
        queryKeys.reading.want("within"),
        queryKeys.reading.want("wishlist"),
        queryKeys.reading.finished(2026),
        queryKeys.reading.finished("undated"),
        queryKeys.reading.abandoned(),
        queryKeys.reading.position("file-1"),
      ],
    },
    {
      root: queryKeys.loans.all,
      queries: [
        queryKeys.loans.list("lent"),
        queryKeys.loans.list("borrowed"),
        queryKeys.loans.list("returned"),
      ],
    },
    {
      root: queryKeys.statistics.all,
      queries: [
        queryKeys.statistics.members(),
        queryKeys.statistics.report("user-1", 2026, "2026-04-01"),
        queryKeys.statistics.report(undefined, 2026, "2026-04-01"),
        queryKeys.statistics.books("user-1", { kind: "undated" }),
        queryKeys.statistics.books(undefined, { kind: "undated" }),
      ],
    },
    {
      root: queryKeys.uploads.all,
      queries: [queryKeys.uploads.import()],
    },
  ];

  it("prefixes every feature query with its root key", () => {
    for (const { root, queries } of features) {
      for (const query of queries) {
        expect(startsWith(query, root)).toBe(true);
      }
    }
  });

  it("gives every top-level feature a distinct root segment", () => {
    const roots = [
      queryKeys.instance[0],
      queryKeys.session[0],
      queryKeys.library.all[0],
      queryKeys.books.all[0],
      queryKeys.audiobooks.all[0],
      queryKeys.reading.all[0],
      queryKeys.loans.all[0],
      queryKeys.contacts.all[0],
      queryKeys.locations.all[0],
      queryKeys.genres.all[0],
      queryKeys.statistics.all[0],
      queryKeys.uploads.all[0],
      queryKeys.filePatterns.all[0],
      queryKeys.users.all[0],
    ];
    expect(new Set(roots).size).toBe(roots.length);
  });

  it("falls back to household when statistics report has no userId", () => {
    expect(queryKeys.statistics.report(undefined, 2026, "2026-04-01")).toEqual([
      "statistics",
      "household",
      2026,
      "2026-04-01",
    ]);
  });
});

describe("invalidations", () => {
  it("lists each root key at most once per group", () => {
    for (const keys of Object.values(invalidations)) {
      const serialized = keys.map((key) => JSON.stringify(key));
      expect(new Set(serialized).size).toBe(serialized.length);
    }
  });

  it("invalidates every dependent query and leaves unrelated ones alone", async () => {
    const client = new QueryClient();
    const samples: Record<string, QueryKey[]> = {
      library: [
        queryKeys.library.books({}),
        queryKeys.library.summary(),
        queryKeys.library.lendable("a"),
        queryKeys.library.lines({ q: "a", limit: "3" }),
      ],
      books: [queryKeys.books.detail("b1")],
      audiobooks: [queryKeys.audiobooks.detail("f1")],
      files: [
        queryKeys.files.transcript("f1"),
        queryKeys.files.transcriptLines("f1", 1),
      ],
      reading: [
        queryKeys.reading.book("b1"),
        queryKeys.reading.current(),
        queryKeys.reading.position("f1"),
      ],
      loans: [queryKeys.loans.list("lent")],
      contacts: [queryKeys.contacts.all],
      locations: [queryKeys.locations.all],
      genres: [queryKeys.genres.all],
      statistics: [
        queryKeys.statistics.members(),
        queryKeys.statistics.report(undefined, 2026, "2026-04-01"),
      ],
      users: [queryKeys.users.all],
      session: [queryKeys.session],
    };

    const seed = () => {
      client.clear();
      for (const keys of Object.values(samples)) {
        for (const key of keys) client.setQueryData(key, "cached");
      }
    };

    const cases: Array<[InvalidationGroup, string[]]> = [
      [
        "catalogue",
        ["library", "books", "files", "locations", "genres", "reading"],
      ],
      [
        "bookAdded",
        [
          "library",
          "books",
          "files",
          "locations",
          "genres",
          "reading",
          "loans",
          "contacts",
          "statistics",
        ],
      ],
      [
        "bookMetadata",
        ["library", "books", "locations", "genres", "reading", "statistics"],
      ],
      ["reading", ["reading", "statistics", "library", "books"]],
      [
        "loans",
        [
          "library",
          "books",
          "locations",
          "genres",
          "reading",
          "loans",
          "contacts",
        ],
      ],
      ["genres", ["genres", "library", "books", "statistics"]],
      ["locations", ["locations", "library", "books"]],
      ["contacts", ["contacts", "loans"]],
    ];

    for (const [group, expectedFeatures] of cases) {
      seed();
      await invalidate(client, group);
      const expected = new Set(expectedFeatures);
      for (const [feature, keys] of Object.entries(samples)) {
        for (const key of keys) {
          expect(
            client.getQueryState(key)?.isInvalidated,
            `${group} -> ${JSON.stringify(key)}`,
          ).toBe(expected.has(feature));
        }
      }
    }
  });

  it("refreshes the search and the state after a transcript changed", async () => {
    const client = new QueryClient();
    const changed = [
      queryKeys.files.transcript("f1"),
      queryKeys.library.books({ q: "dune" }),
    ];
    const kept = queryKeys.books.detail("b1");
    for (const key of [...changed, kept]) client.setQueryData(key, "cached");

    await invalidate(client, "transcripts");

    for (const key of changed) {
      expect(client.getQueryState(key)?.isInvalidated).toBe(true);
    }
    expect(client.getQueryState(kept)?.isInvalidated).toBe(false);
  });

  describe("after a held deletion", () => {
    const list = queryKeys.genres.all;

    it("fetches the thing's list again when no page shows it", async () => {
      const client = new QueryClient();
      const genres = vi.fn(async () => ["crime"]);
      const report = vi.fn(async () => "report");
      const statistics = queryKeys.statistics.members();
      await client.prefetchQuery({ queryKey: list, queryFn: genres });
      await client.prefetchQuery({ queryKey: statistics, queryFn: report });

      await invalidateHeld(client, "genres", list);

      expect(genres).toHaveBeenCalledTimes(2);
      expect(client.getQueryState(list)?.isInvalidated).toBe(false);
      expect(report).toHaveBeenCalledOnce();
      expect(client.getQueryState(statistics)?.isInvalidated).toBe(true);
    });

    it("is not over while the list still has the thing in it", async () => {
      const client = new QueryClient();
      const genres = vi.fn(async () => ["crime"]);
      await client.prefetchQuery({ queryKey: list, queryFn: genres });
      genres.mockRejectedValueOnce(new Error("offline"));
      client.setDefaultOptions({ queries: { retry: false } });
      const over = vi.fn();
      const refreshed = invalidateHeld(client, "genres", list).then(over);
      await vi.waitFor(() =>
        expect(client.getQueryState(list)?.status).toBe("error"),
      );
      await new Promise((resolve) => setTimeout(resolve, 10));
      expect(over).not.toHaveBeenCalled();

      await client.refetchQueries({ queryKey: list });
      await refreshed;
      expect(over).toHaveBeenCalledOnce();
    });

    it("is over when the list is not kept any more", async () => {
      const client = new QueryClient();
      await invalidateHeld(client, "genres", list);
      const genres = vi.fn(async () => ["crime"]);
      await client.prefetchQuery({ queryKey: list, queryFn: genres });
      genres.mockReturnValue(new Promise(() => {}));
      const refreshed = invalidateHeld(client, "genres", list);
      client.clear();
      await refreshed;
    });
  });
});
