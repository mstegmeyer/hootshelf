import { useCallback, useEffect, useRef, useState } from "react";
import type { BookHit } from "./book-search";

export type BookSearch = {
  query: string;
  hits: BookHit[];
  busy: boolean;
  supported: boolean;
  /** The hit gone to last. */
  chosen: BookHit | null;
};

/** The reader's search, kept until the reader is left. */
export function useBookSearch(
  find: (query: string) => AsyncGenerator<BookHit[]> | null,
) {
  const [search, setSearch] = useState<BookSearch | null>(null);
  const latest = useRef(0);
  // Stops a search that is still running.
  useEffect(
    () => () => {
      latest.current += 1;
    },
    [],
  );

  const run = useCallback(
    async (query: string) => {
      const trimmed = query.trim();
      const mine = ++latest.current;
      const found = trimmed ? find(trimmed) : null;
      if (!found) {
        setSearch(null);
        return;
      }
      let next: BookSearch = {
        query: trimmed,
        hits: [],
        busy: true,
        supported: true,
        chosen: null,
      };
      const show = (change: Partial<BookSearch>) => {
        next = { ...next, ...change };
        setSearch((shown) => ({
          ...next,
          chosen: shown?.query === trimmed ? shown.chosen : null,
        }));
      };
      setSearch(next);
      try {
        for await (const hits of found) {
          if (mine !== latest.current) return;
          if (hits.length > 0) show({ hits: [...next.hits, ...hits] });
        }
        show({ busy: false });
      } catch {
        if (mine === latest.current) show({ busy: false, supported: false });
      }
    },
    [find],
  );

  const choose = useCallback((chosen: BookHit) => {
    setSearch((shown) => shown && { ...shown, chosen });
  }, []);

  return { search, run, choose };
}
