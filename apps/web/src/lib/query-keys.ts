import type {
  Query,
  QueryClient,
  QueryFilters,
  QueryKey,
} from "@tanstack/react-query";
import type { LibraryFilters } from "../features/library/search";
import type { LoanList, LoansOf } from "../features/loans/queries";
import { isNotFoundError } from "./query-client";

/**
 * Every TanStack Query key in the web app. Each feature owns a root key
 * (`all`), and every query of that feature starts with it so invalidating the
 * root reaches all of them.
 */
export const queryKeys = {
  instance: ["instance"] as const,
  session: ["session"] as const,
  appPasswords: ["app-passwords"] as const,
  apiKeys: ["api-keys"] as const,
  phones: ["phones"] as const,
  playerSettings: ["player-settings"] as const,

  library: {
    all: ["library"] as const,
    /** The lists of books, whatever their filters. */
    lists: () => ["library", "books"] as const,
    books: (filters: LibraryFilters) => ["library", "books", filters] as const,
    series: (id: string) => ["library", "series", id] as const,
    facets: (filters: LibraryFilters, without: string[]) =>
      ["library", "facets", filters, without] as const,
    summary: () => ["library", "summary"] as const,
    /** Every answer of the shelves. */
    allShelves: () => ["library", "shelves"] as const,
    shelves: (filters: LibraryFilters) =>
      ["library", "shelves", filters] as const,
    languages: () => ["library", "languages"] as const,
    lendable: (query: string) => ["library", "lendable", query] as const,
    suggestions: (query: string) => ["library", "suggestions", query] as const,
    lines: (search: object) => ["library", "lines", search] as const,
  },

  /** What the catalogues have for an ISBN or some words. */
  catalogueLookup: (question: string) =>
    ["catalogue-lookup", question] as const,

  books: {
    all: ["books"] as const,
    detail: (id: string) => ["books", id] as const,
  },

  covers: {
    all: ["covers"] as const,
    list: (
      isbns: string[],
      language: string | null,
      title: string,
      author: string | undefined,
    ) => ["covers", isbns, language, title, author] as const,
  },

  audiobooks: {
    all: ["audiobooks"] as const,
    detail: (fileId: string) => ["audiobooks", "detail", fileId] as const,
  },

  files: {
    all: ["files"] as const,
    info: (fileId: string) => ["files", "info", fileId] as const,
    transcript: (fileId: string) => ["files", "transcript", fileId] as const,
    /** `createdAt` is the transcript's: another one has other lines. */
    transcriptLines: (fileId: string, createdAt: number) =>
      ["files", "transcript", fileId, "lines", createdAt] as const,
  },

  marks: {
    all: ["marks"] as const,
    book: (bookId: string) => ["marks", bookId] as const,
    shared: (bookId: string) => ["marks", "shared", bookId] as const,
  },

  reading: {
    all: ["reading"] as const,
    book: (bookId: string) => ["reading", "book", bookId] as const,
    next: (bookId: string) => ["reading", "next", bookId] as const,
    household: (bookId: string) => ["reading", "household", bookId] as const,
    householdActivity: () => ["reading", "household", "activity"] as const,
    householdCurrent: () => ["reading", "household", "current"] as const,
    current: () => ["reading", "current"] as const,
    want: (reach: "within" | "wishlist") => ["reading", "want", reach] as const,
    finished: (year: number | "undated") =>
      ["reading", "finished", year] as const,
    abandoned: () => ["reading", "abandoned"] as const,
    wishlistLink: () => ["reading", "wishlist-link"] as const,
    wishlistBooks: () => ["reading", "wishlist-books"] as const,
    householdWishlists: () => ["reading", "household", "wishlists"] as const,
    position: (fileId: string) => ["reading", "position", fileId] as const,
  },

  /** A wishlist seen through its link, by whoever has it. */
  sharedWishlist: {
    all: ["shared-wishlist"] as const,
    list: (token: string) => ["shared-wishlist", token] as const,
  },

  loans: {
    all: ["loans"] as const,
    /** Also the start of the keys of what is `of` somebody or a book. */
    list: (list: LoanList, of?: LoansOf) =>
      of ? (["loans", list, of] as const) : (["loans", list] as const),
    /** All that are open, at once. */
    open: (list: "lent" | "borrowed") => ["loans", list, "open"] as const,
  },

  contacts: {
    all: ["contacts"] as const,
  },

  locations: {
    all: ["locations"] as const,
  },

  genres: {
    all: ["genres"] as const,
  },

  series: {
    all: ["series"] as const,
  },

  statistics: {
    all: ["statistics"] as const,
    members: () => ["statistics", "members"] as const,
    report: (userId: string | undefined, year: number, today: string) =>
      ["statistics", userId ?? "household", year, today] as const,
    books: (userId: string | undefined, bar: object) =>
      ["statistics", "books", userId ?? "household", bar] as const,
    journal: (userId: string | undefined, year: number, today: string) =>
      ["statistics", "journal", userId ?? "household", year, today] as const,
  },

  uploads: {
    all: ["uploads"] as const,
    import: () => ["uploads", "import"] as const,
    batch: () => ["uploads", "batch"] as const,
    audiobookBatch: () => ["uploads", "audiobook-batch"] as const,
  },

  users: {
    all: ["users"] as const,
    defaultLanguage: () => ["users", "default-language"] as const,
  },

  catalogues: {
    all: ["catalogues"] as const,
  },

  filePatterns: {
    all: ["file-patterns"] as const,
  },
} as const;

/**
 * Which query roots a change of each kind invalidates. Kept in one place so
 * cross-feature dependencies are visible rather than repeated by hand.
 */
export const invalidations = {
  /** A book, copy, cover or stored file changed. */
  catalogue: [
    queryKeys.library.all,
    queryKeys.books.all,
    queryKeys.files.all,
    queryKeys.locations.all,
    queryKeys.genres.all,
    queryKeys.series.all,
    queryKeys.reading.all,
    queryKeys.marks.all,
  ],
  /** A book was added, possibly with a borrowed loan, new contact or reading status. */
  bookAdded: [
    queryKeys.library.all,
    queryKeys.books.all,
    queryKeys.files.all,
    queryKeys.locations.all,
    queryKeys.genres.all,
    queryKeys.series.all,
    queryKeys.reading.all,
    queryKeys.loans.all,
    queryKeys.contacts.all,
    queryKeys.statistics.all,
  ],
  /** Books were removed with their copies and files; loans and statistics may name them. */
  booksRemoved: [
    queryKeys.library.all,
    queryKeys.books.all,
    queryKeys.audiobooks.all,
    queryKeys.files.all,
    queryKeys.locations.all,
    queryKeys.genres.all,
    queryKeys.series.all,
    queryKeys.reading.all,
    queryKeys.loans.all,
    queryKeys.statistics.all,
    queryKeys.marks.all,
  ],
  /** A book's metadata was refreshed from the catalogues (including page count and genre). */
  bookMetadata: [
    queryKeys.library.all,
    queryKeys.books.all,
    queryKeys.locations.all,
    queryKeys.genres.all,
    queryKeys.series.all,
    queryKeys.reading.all,
    queryKeys.statistics.all,
  ],
  /** Reading status, dates, progress or listening position changed. */
  reading: [
    queryKeys.reading.all,
    queryKeys.statistics.all,
    queryKeys.library.all,
    queryKeys.books.all,
  ],
  /** A loan was created, edited, returned or deleted. */
  loans: [
    queryKeys.library.all,
    queryKeys.books.all,
    queryKeys.locations.all,
    queryKeys.genres.all,
    queryKeys.reading.all,
    queryKeys.loans.all,
    queryKeys.contacts.all,
  ],
  /** A genre was added, renamed or deleted. */
  genres: [
    queryKeys.genres.all,
    queryKeys.library.all,
    queryKeys.books.all,
    queryKeys.statistics.all,
  ],
  /** A series was renamed. */
  series: [queryKeys.series.all, queryKeys.library.all, queryKeys.books.all],
  /** A location was renamed, moved or deleted. */
  locations: [
    queryKeys.locations.all,
    queryKeys.library.all,
    queryKeys.books.all,
  ],
  /** A contact was added, renamed or deleted. */
  contacts: [queryKeys.contacts.all, queryKeys.loans.all],
  /** A transcript was uploaded or removed. */
  transcripts: [queryKeys.files.all, queryKeys.library.all],
  /** One's own link to the wishlist was switched off. */
  wishlistLink: [queryKeys.reading.wishlistLink()],
  /** A yearly reading goal was set, changed or removed. */
  statistics: [queryKeys.statistics.all],
} as const satisfies Record<string, readonly QueryKey[]>;

export type InvalidationGroup = keyof typeof invalidations;

/** Invalidates every query root that depends on the given change. */
export const invalidate = (
  queryClient: QueryClient,
  group: InvalidationGroup,
) =>
  Promise.all(
    invalidations[group].map((queryKey) =>
      queryClient.invalidateQueries({ queryKey }),
    ),
  );

/**
 * Whether old data waits for an answer. After a 404 there is nothing to wait
 * for, and what is switched off does not ask.
 */
const isOutOfDate = (query: Query) =>
  query.state.data !== undefined &&
  query.state.isInvalidated &&
  !isNotFoundError(query.state.error) &&
  !query.isDisabled();

/**
 * Resolves once nothing of `filters` is out of date, and at the latest with
 * the next answer: what fails for good must not hold up the rest for ever.
 */
const upToDate = (queryClient: QueryClient, filters: QueryFilters) =>
  new Promise<void>((resolve) => {
    const cache = queryClient.getQueryCache();
    const cached = () => cache.findAll(filters);
    if (!cached().some(isOutOfDate)) {
      resolve();
      return;
    }
    const unsubscribe = cache.subscribe((event) => {
      const isAnswer =
        event.type === "updated" &&
        event.action.type === "success" &&
        cached().includes(event.query);
      if (!isAnswer && cached().some(isOutOfDate)) return;
      unsubscribe();
      resolve();
    });
  });

/**
 * `invalidate` after a held deletion, which may be sent when the thing's own
 * `list` is no longer on the screen. Fetches that list too, or it would show
 * the thing for a moment on the way back, and is not over before it is there:
 * without a connection that can take a while, and the thing stays away.
 *
 * A page that goes with the thing has to be left in `send`: its own list
 * answers 404 then, which ends the wait, and the page would show the thing or
 * an error for a moment.
 *
 * Every cached list under the key is fetched, so pass a narrow one: all of
 * `queryKeys.library.all` would be each filter and suggestion used so far. The
 * library without filters is such a key as well, unless it is `exact`.
 */
export async function invalidateHeld(
  queryClient: QueryClient,
  group: InvalidationGroup,
  list: QueryKey,
  { exact = false } = {},
) {
  const filters = { queryKey: list, exact };
  await Promise.all([
    invalidate(queryClient, group),
    queryClient.refetchQueries({ ...filters, type: "inactive" }),
  ]);
  await upToDate(queryClient, filters);
}
