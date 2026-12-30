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

/** Imports the choices one at a time, so that progress shows and a stop waits only for one. */
export async function runImport<R, C>(
  choices: readonly C[],
  send: (choice: C) => Promise<R>,
  onResult: (result: R, done: number) => void,
  stopped: () => boolean,
) {
  let done = 0;
  for (const choice of choices) {
    if (stopped()) return false;
    const result = await send(choice);
    done += 1;
    onResult(result, done);
  }
  return true;
}
