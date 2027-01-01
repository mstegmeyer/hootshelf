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
  setGaveUp,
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

/** The picks under way, and until when an import waits for each. */
const picking = new Map<string, number>();

/** So long an import waits for a lookup, and for an edition the user picked. */
const lookupWaitMs = 10_000;

function question(kind: ImportKind, key: string) {
  const id = `${kind}/${key}`;
  const own = Symbol();
  asked.set(id, own);
  picking.delete(id);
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
  picking.set(`${kind}/${item.key}`, Date.now() + lookupWaitMs);
  // The library may have the edition: its books then sort the item.
  setInDraft(kind, "offers", item.key, candidate);
  if (candidate.matches.length > 0) {
    setInDraft(kind, "chosen", item.key, undefined);
  }
  // Without its lookup, the edition has what the search says.
  const full = candidate.isbn13
    ? await lookupIsbn(candidate.isbn13).catch(() => null)
    : null;
  if (!isCurrent()) return;
  picking.delete(`${kind}/${item.key}`);
  setLookup(kind, item.key, source.picked(item, candidate, full, candidates));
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
  if (draft.gaveUp) return;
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
  ).then((gaveUp) => {
    if (workers.get(kind) !== queue) return;
    workers.delete(kind);
    if (gaveUp) setGaveUp(kind, true);
  });
}

/** Asks anew about what the catalogues did not answer for. */
export function askAgain(kind: ImportKind) {
  for (const [key, lookup] of draftOf(kind).lookups) {
    if (lookup.state === "failed" && lookup.reason === "unavailable") {
      forget(kind, key);
      asked.delete(`${kind}/${key}`);
    }
  }
  setGaveUp(kind, false);
}

/** Forgets all that was asked, for a look into the folder anew. */
export function dropLookups(kind: ImportKind) {
  workers.delete(kind);
  for (const id of asked.keys()) {
    if (id.startsWith(`${kind}/`)) {
      asked.delete(id);
      picking.delete(id);
    }
  }
}

onDropImports.push(() => {
  workers.clear();
  asked.clear();
  picking.clear();
});

const isLookedUp = (kind: ImportKind, key: string) =>
  !workers.get(kind)?.has(key) &&
  draftOf(kind).lookups.get(key)?.state !== "fetching";

type Progress = {
  count: number;
  done: number;
  added: number;
  failures: { key: string; title: string; problem: { code: string } }[];
  arrived: Arrived[];
  undecided: number;
  taken: Set<string>;
};

type Job<T> = {
  queue: Queued[];
  items: Map<string, T>;
  /** All the folder's items, of which some may still need a decision. */
  folder: readonly T[];
  progress: Progress;
};

const jobs = new Map<ImportKind, Job<never>>();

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
  // Without details, the server looks the book up itself.
  const details =
    lookup && isLookedUp(source.kind, item.key) ? detailsOf(lookup) : null;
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
  folder: readonly T[],
) {
  const job = jobs.get(kind) as Job<T> | undefined;
  if (!job || runOf(kind).state !== "running") return false;
  job.folder = folder;
  add(kind, job, items);
  return true;
}

function add<T extends FolderItem>(
  kind: ImportKind,
  job: Job<T>,
  items: readonly T[],
) {
  const until = Date.now() + lookupWaitMs;
  for (const item of items) {
    if (job.progress.taken.has(item.key)) continue;
    job.items.set(item.key, item);
    // A pick has its own time, and another when it is tried again.
    const pickedUntil = picking.get(`${kind}/${item.key}`) ?? 0;
    job.queue.push({
      key: item.key,
      until: pickedUntil > Date.now() ? pickedUntil : until,
    });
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
  folder: readonly T[] = items,
) {
  const { kind } = source;
  const job: Job<T> = {
    queue: [],
    items: new Map(),
    folder,
    progress: {
      count: 0,
      done: 0,
      added: 0,
      failures: [],
      arrived: [],
      undecided: 0,
      taken: new Set(),
    },
  };
  jobs.set(kind, job as unknown as Job<never>);
  add(kind, job, items);
  const { progress } = job;
  const needsDecision = (item: T) => {
    const draft = draftOf(kind);
    const { key } = item;
    return (
      !progress.taken.has(key) &&
      !draft.failures.has(key) &&
      groupOf(
        offered(source, item, draft),
        lookupOf(draft, key),
        draft.chosen.get(key),
      ) === "decision"
    );
  };
  const tell = (state: "running" | "stopped" | "done", error?: Error) => {
    // Once it ends, only what arrived is not the folder's any more.
    if (state !== "running") {
      progress.taken = new Set(progress.arrived.map(({ key }) => key));
    }
    progress.undecided = job.folder.filter(needsDecision).length;
    report({ state, ...progress, ...(error && { error }) });
  };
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
    const fail = (problem: { code: string }) => {
      const failure = { key, title: sent.title, problem };
      progress.failures = [...progress.failures, failure];
      setInDraft(kind, "failures", key, failure);
    };
    // An edition the user picked is never left out unsaid.
    if (sent.choice.action === "new" && picking.has(`${kind}/${key}`)) {
      progress.done += 1;
      fail({ code: "edition_unanswered" });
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
      // A later file at the same path is another book.
      workers.get(kind)?.delete(key);
      asked.delete(`${kind}/${key}`);
      picking.delete(`${kind}/${key}`);
      for (const part of ["chosen", "lookups", "offers", "failures"] as const) {
        setInDraft(kind, part, key, undefined);
      }
    } else if (result?.error) {
      fail(result.error);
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
