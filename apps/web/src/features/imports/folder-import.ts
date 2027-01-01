import type { QueryClient, QueryKey } from "@tanstack/react-query";
import type { Candidate } from "../books/queries";
import { type BookMatch, bookQuery, lookupIsbn } from "../books/queries";
import {
  type Choice,
  chosenOption,
  type Option,
  type Queued,
  runQueue,
} from "./choices";
import { groupOf } from "./groups";
import {
  type Answer,
  detailsOf,
  fetchEach,
  type RowLookup,
  withMatches,
} from "./lookups";
import {
  type Arrived,
  changeOrAfter,
  type Draft,
  draftOf,
  type ImportKind,
  onDropImports,
  type Run,
  runOf,
  setInDraft,
} from "./run-store";

// The import of a folder: its lookups and the sending, which both go on when
// the page is left.

export type FolderItem = {
  key: string;
  book: { title: string; authors: string[] };
  proposal: "new" | "attach" | "skip";
  bookId: string | null;
  matches: BookMatch[];
  problem: { code: string; message: string } | null;
};

export type ImportResult = {
  key: string;
  bookId: string | null;
  error: { code: string } | null;
};

/** What tells one kind of folder from the other. */
export type Source<
  T extends FolderItem,
  D extends { coverUrl: string | null },
> = {
  kind: ImportKind;
  queryKey: QueryKey;
  ask: (key: string) => Promise<Answer<Candidate>>;
  lookedUp: (item: T, answer: Answer<Candidate>) => RowLookup<Candidate, D>;
  picked: (
    item: T,
    candidate: Candidate,
    full: Candidate | null,
    candidates: Candidate[],
  ) => RowLookup<Candidate, D>;
  formatsOf: (item: T) => (string | null)[];
  /** Whether the catalogues are asked about the item without anyone asking. */
  asksUnasked: (item: T) => boolean;
  send: (choice: Choice<D>, item: T) => Promise<ImportResult | undefined>;
};

/** The item with the library's books of what the catalogues found. */
export function offered<
  T extends FolderItem,
  D extends { coverUrl: string | null },
>(source: Source<T, D>, item: T, draft: Draft): T {
  const found = draft.offers.get(item.key);
  return found ? withMatches(item, found, source.formatsOf(item)) : item;
}

export const lookupOf = <D>(draft: Draft, key: string) =>
  draft.lookups.get(key) as RowLookup<Candidate, D> | undefined;

/** The last question about each item, so that only its answer counts. */
const asked = new Map<string, symbol>();
const workers = new Map<ImportKind, Map<string, () => Promise<boolean>>>();

function question(kind: ImportKind, key: string) {
  const id = `${kind}/${key}`;
  const own = Symbol();
  asked.set(id, own);
  return () => asked.get(id) === own;
}

const setLookup = <D>(
  kind: ImportKind,
  key: string,
  lookup: RowLookup<Candidate, D> | undefined,
) => setInDraft(kind, "lookups", key, lookup as never);

/** Looks the item up; an error of the catalogues becomes its result. */
export async function lookUp<
  T extends FolderItem,
  D extends { coverUrl: string | null },
>(source: Source<T, D>, item: T) {
  const { kind } = source;
  const isCurrent = question(kind, item.key);
  workers.get(kind)?.delete(item.key);
  setLookup(kind, item.key, { state: "fetching" });
  let lookup: RowLookup<Candidate, D>;
  try {
    const answer = await source.ask(item.key);
    if (!isCurrent()) return null;
    lookup = source.lookedUp(item, answer);
    if (answer.match) setInDraft(kind, "offers", item.key, answer.match);
  } catch {
    if (!isCurrent()) return null;
    lookup = { state: "failed", reason: "unavailable" };
  }
  setLookup(kind, item.key, lookup);
  return lookup;
}

/** The edition the user picked for the item. */
export async function pick<
  T extends FolderItem,
  D extends { coverUrl: string | null },
>(
  source: Source<T, D>,
  item: T,
  candidate: Candidate,
  candidates: Candidate[],
) {
  const { kind } = source;
  const isCurrent = question(kind, item.key);
  workers.get(kind)?.delete(item.key);
  setLookup(kind, item.key, { state: "fetching" });
  // Without its lookup, the edition has what the search says.
  const full = candidate.isbn13
    ? await lookupIsbn(candidate.isbn13).catch(() => null)
    : null;
  if (!isCurrent()) return;
  setLookup(kind, item.key, source.picked(item, candidate, full, candidates));
  setInDraft(kind, "offers", item.key, candidate);
}

/** Back to what the files say, and to what the user had before. */
export function forget(
  kind: ImportKind,
  key: string,
  before?: Draft["lookups"] extends ReadonlyMap<string, infer V> ? V : never,
) {
  question(kind, key);
  setLookup(kind, key, before);
  setInDraft(kind, "offers", key, undefined);
}

/**
 * Looks up, one after another, as the catalogues refuse many requests at once,
 * the items that nobody has asked about yet.
 */
export function want<
  T extends FolderItem,
  D extends { coverUrl: string | null },
>(source: Source<T, D>, items: readonly T[]) {
  const { kind } = source;
  const draft = draftOf(kind);
  const running = workers.get(kind);
  const queue = running ?? new Map<string, () => Promise<boolean>>();
  for (const item of items) {
    const isOpen =
      !draft.lookups.has(item.key) &&
      !asked.has(`${kind}/${item.key}`) &&
      source.asksUnasked(item);
    if (!isOpen) continue;
    queue.set(item.key, async () => {
      const lookup = await lookUp(source, item);
      return !(lookup?.state === "failed" && lookup.reason === "unavailable");
    });
  }
  if (running || queue.size === 0) return;
  workers.set(kind, queue);
  // A map's iterator takes what is added on the way, and skips what is taken out.
  void fetchEach(
    queue,
    ([key, ask]) => {
      queue.delete(key);
      return ask();
    },
    () => workers.get(kind) !== queue,
  ).then(() => {
    if (workers.get(kind) === queue) workers.delete(kind);
  });
}

/** Forgets all that was asked, for a look into the folder anew. */
export function dropLookups(kind: ImportKind) {
  workers.delete(kind);
  for (const id of asked.keys()) {
    if (id.startsWith(`${kind}/`)) asked.delete(id);
  }
}

onDropImports.push(() => {
  workers.clear();
  asked.clear();
});

const isLookedUp = (kind: ImportKind, key: string) =>
  !workers.get(kind)?.has(key) &&
  draftOf(kind).lookups.get(key)?.state !== "fetching";

/** So long an import waits for a lookup, before it takes the files' details. */
const lookupWaitMs = 10_000;

type Progress = {
  count: number;
  done: number;
  added: number;
  failures: { key: string; title: string; problem: { code: string } }[];
  arrived: Arrived[];
  taken: Set<string>;
};

type Job<T> = { queue: Queued[]; items: Map<string, T>; progress: Progress };

const jobs = new Map<ImportKind, Job<never>>();

const noAnswer: Answer<Candidate> = {
  foundBy: null,
  match: null,
  candidates: [],
  doubtfulIsbns: [],
};

/** The item as it is sent now; null when it needs a decision after all. */
function choiceFor<T extends FolderItem, D extends { coverUrl: string | null }>(
  source: Source<T, D>,
  item: T,
): { choice: Choice<D>; title: string; authors: string[] } | null {
  const draft = draftOf(source.kind);
  const merged = offered(source, item, draft);
  const lookup = lookupOf<D>(draft, item.key);
  const chosen = draft.chosen.get(item.key);
  if (groupOf(merged, lookup, chosen) !== "ready") return null;
  const option: Option = chosenOption(merged, draft.chosen);
  if (option === "skip") return null;
  const { title, authors } = item.book;
  if (option !== "new") {
    const bookId = option.slice("attach:".length);
    const found = merged.matches.find((match) => match.book.id === bookId);
    return {
      choice: { key: item.key, action: "attach", bookId },
      title: found?.book.title ?? title,
      authors: found?.book.authors ?? authors,
    };
  }
  let details = lookup ? detailsOf(lookup) : null;
  if (!isLookedUp(source.kind, item.key)) {
    details = detailsOf(source.lookedUp(item, noAnswer));
  }
  const shown = details as { title?: string; authors?: string[] } | null;
  return {
    choice: { key: item.key, action: "new", ...(details && { details }) },
    title: shown?.title || title,
    authors: shown?.authors?.length ? shown.authors : authors,
  };
}

/** Puts the items into the import that runs; without one there is none. */
export function enqueue<T extends FolderItem>(
  kind: ImportKind,
  items: readonly T[],
) {
  const job = jobs.get(kind) as Job<T> | undefined;
  if (!job || runOf(kind).state !== "running") return false;
  add(job, items);
  return true;
}

function add<T extends FolderItem>(job: Job<T>, items: readonly T[]) {
  const until = Date.now() + lookupWaitMs;
  for (const item of items) {
    if (job.progress.taken.has(item.key)) continue;
    job.items.set(item.key, item);
    job.queue.push({ key: item.key, until });
    job.progress.taken = new Set(job.progress.taken).add(item.key);
    job.progress.count += 1;
  }
}

/** Imports the items, one at a time, and reports how far it is. */
export async function importFolder<
  T extends FolderItem,
  D extends { coverUrl: string | null },
>(
  source: Source<T, D>,
  items: readonly T[],
  queryClient: QueryClient,
  report: (run: Run) => void,
  isStopped: () => boolean,
) {
  const { kind } = source;
  const job: Job<T> = {
    queue: [],
    items: new Map(),
    progress: {
      count: 0,
      done: 0,
      added: 0,
      failures: [],
      arrived: [],
      taken: new Set(),
    },
  };
  jobs.set(kind, job as unknown as Job<never>);
  add(job, items);
  const { progress } = job;
  const tell = (state: "running" | "stopped" | "done", error?: Error) =>
    report({ state, ...progress, ...(error && { error }) });
  tell("running");

  const send = async (key: string) => {
    const item = job.items.get(key) as T;
    const sent = choiceFor(source, item);
    if (!sent) {
      progress.taken = new Set(progress.taken);
      progress.taken.delete(key);
      progress.count -= 1;
      tell("running");
      return;
    }
    const result = await source.send(sent.choice, item);
    progress.done += 1;
    if (result?.bookId) {
      const book = await queryClient
        .fetchQuery(bookQuery(result.bookId))
        .catch(() => null);
      progress.added += 1;
      progress.arrived = [
        ...progress.arrived,
        {
          key,
          bookId: result.bookId,
          title: book?.title ?? sent.title,
          authors: sent.authors,
          coverUrl: book?.coverUrl ?? null,
        },
      ];
      for (const part of ["chosen", "lookups", "offers", "failures"] as const) {
        setInDraft(kind, part, key, undefined);
      }
    } else if (result?.error) {
      const failure = { key, title: sent.title, problem: result.error };
      progress.failures = [...progress.failures, failure];
      setInDraft(kind, "failures", key, failure);
    }
    tell("running");
  };

  try {
    const finished = await runQueue(job.queue, {
      isLookedUp: (key) => isLookedUp(kind, key),
      send,
      wait: changeOrAfter,
      now: Date.now,
      isStopped,
    });
    tell(finished ? "done" : "stopped");
  } catch (caught) {
    tell("stopped", caught as Error);
  }
}
