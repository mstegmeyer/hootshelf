/** A new book's details, as the import sends them in place of the files'. */
export type Details = {
  title: string;
  /** In place of the files' own, which stay without them. */
  isbns?: string[];
  subtitle: string | null;
  authors: string[];
  description: string | null;
  pageCount: number | null;
  publishedYear: number | null;
  language: string | null;
  genreId: string | null;
  seriesName?: string;
  seriesPosition?: number | null;
  coverUrl: string | null;
  sources: Lookup["sources"];
};

/** What to do with an item of the import folder, as the server takes it. */
export type Choice<D = Details> =
  | { key: string; action: "new"; details?: D }
  | { key: string; action: "attach"; bookId: string };

/** What the files say about the book, as the server proposes it. */
export type FileBook = {
  title: string;
  authors: string[];
  isbns: string[];
  description: string | null;
  publishedYear: number | null;
  language: string | null;
  genreId: string | null;
  series: { name: string; position: number | null } | null;
};

/** What a catalogue lookup found. */
type Lookup = {
  title: string;
  subtitle: string | null;
  authors: string[];
  description: string | null;
  pageCount: number | null;
  publishedYear: number | null;
  language: string | null;
  genreId: string | null;
  coverUrl: string | null;
  sources: ("openlibrary" | "googlebooks" | "dnb" | "bnf" | "bne" | "epub")[];
  series: { name: string; position: number | null } | null;
};

/**
 * The details of a lookup, completed by the files': as when a book is
 * updated from the catalogues, what they have nothing for keeps its value.
 */
export function fetchedDetails(files: FileBook, found: Lookup): Details {
  const series = found.series ?? files.series;
  return {
    title: found.title || files.title,
    subtitle: found.subtitle,
    authors: found.authors.length > 0 ? found.authors : files.authors,
    description: found.description ?? files.description,
    pageCount: found.pageCount,
    publishedYear: found.publishedYear ?? files.publishedYear,
    language: found.language ?? files.language,
    genreId: found.genreId ?? files.genreId,
    ...(series
      ? { seriesName: series.name, seriesPosition: series.position }
      : {}),
    coverUrl: found.coverUrl,
    sources: found.sources,
  };
}

/** The choice a select shows: `new`, `skip` or `attach:<bookId>`. */
export type Option = "new" | "skip" | `attach:${string}`;

type Proposed = {
  key: string;
  proposal: "new" | "attach" | "skip";
  bookId: string | null;
};

/** The server's proposal as the select's value. */
export function proposedOption(item: Proposed): Option {
  if (item.proposal === "attach" && item.bookId) {
    return `attach:${item.bookId}`;
  }
  return item.proposal === "new" ? "new" : "skip";
}

/** The option chosen for each item: the user's, else the proposal. */
export function chosenOption(
  item: Proposed,
  chosen: ReadonlyMap<string, Option>,
): Option {
  return chosen.get(item.key) ?? proposedOption(item);
}

/**
 * The items to send, in their order, skipped ones left out; a new book takes
 * the details fetched for it.
 */
export function choicesOf<D = Details>(
  items: readonly Proposed[],
  chosen: ReadonlyMap<string, Option>,
  fetched: ReadonlyMap<string, D> = new Map(),
): Choice<D>[] {
  return items.flatMap((item): Choice<D>[] => {
    const option = chosenOption(item, chosen);
    if (option === "skip") return [];
    if (option === "new") {
      const details = fetched.get(item.key);
      return [{ key: item.key, action: "new", ...(details && { details }) }];
    }
    return [
      {
        key: item.key,
        action: "attach",
        bookId: option.slice("attach:".length),
      },
    ];
  });
}

/** What waits to be imported, and until when it may wait for its lookup. */
export type Queued = { key: string; until: number };

/**
 * Imports the queue one at a time, those whose lookup has ended first, so that
 * nobody waits behind a slow one. The queue may grow while it runs; a stop
 * waits only for the one under way.
 */
export async function runQueue(
  queue: Queued[],
  {
    isLookedUp,
    send,
    wait,
    now,
    isStopped,
  }: {
    isLookedUp: (key: string) => boolean;
    send: (key: string) => Promise<void>;
    /** Until a lookup ends or a stop is asked, at most `ms`. */
    wait: (ms: number) => Promise<void>;
    now: () => number;
    isStopped: () => boolean;
  },
) {
  while (queue.length > 0) {
    if (isStopped()) return false;
    const index = queue.findIndex(
      ({ key, until }) => isLookedUp(key) || now() >= until,
    );
    const next = queue[index];
    if (!next) {
      await wait(Math.min(...queue.map(({ until }) => until)) - now());
      continue;
    }
    queue.splice(index, 1);
    await send(next.key);
  }
  return true;
}
