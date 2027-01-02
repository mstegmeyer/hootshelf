import { useRouter } from "@tanstack/react-router";
import { useEffect, useSyncExternalStore } from "react";
import { useTranslation } from "react-i18next";
import { useFormat } from "../../lib/format";
import { useErrorMessage } from "../../lib/use-error-message";
import { activities } from "../activity/activities";
import type { BookMatch, Candidate } from "../books/queries";
import type { Option } from "./choices";
import type { RowLookup } from "./lookups";
import { forgetReadingImport } from "./reading-draft";

type Problem = { code: string };
export type Failure = { key: string; title: string; problem: Problem };
export type Run =
  | { state: "choosing" }
  | {
      state: "running" | "stopped" | "done";
      count: number;
      done: number;
      added: number;
      failures: Failure[];
      /** The books that got something, in the order they came. */
      arrived: Arrived[];
      /** How many items of the folder still need a decision. */
      undecided: number;
      /** The items that wait, are under way or arrived. */
      taken: ReadonlySet<string>;
      /** What broke it off. */
      error?: Error;
    };

export type Arrived = {
  key: string;
  bookId: string;
  title: string;
  authors: string[];
  coverUrl: string | null;
};

const pages = {
  ebooks: "/settings/import-ebooks",
  audiobooks: "/settings/import-audiobooks",
  reading: "/settings/reading-import",
} as const;
export type ImportKind = keyof typeof pages;

const choosing: Run = { state: "choosing" };
/** Above the pages, so that an import goes on in sight when its page is left. */
const runs = new Map<ImportKind, { run: Run; isStopped: boolean }>();
const listeners = new Set<() => void>();
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};
const tell = () => {
  for (const listener of listeners) listener();
};
const activityOf = (kind: ImportKind) => `import-${kind}`;

/** What was decided about the folder's items, and found out about them. */
export type Draft = {
  chosen: ReadonlyMap<string, Option>;
  // The details are the kind's own, which only its source reads.
  lookups: ReadonlyMap<string, RowLookup<Candidate, never>>;
  /** What the catalogues say an item is, with the library's books of it. */
  offers: ReadonlyMap<string, { title: string; matches: BookMatch[] }>;
  failures: ReadonlyMap<string, Failure>;
  /** Whether the catalogues did not answer and are asked no more. */
  gaveUp: boolean;
};

const emptyDraft: Draft = {
  chosen: new Map(),
  lookups: new Map(),
  offers: new Map(),
  failures: new Map(),
  gaveUp: false,
};
/** Above the pages too: leaving one loses no decision. */
const drafts = new Map<ImportKind, Draft>();

export const draftOf = (kind: ImportKind) => drafts.get(kind) ?? emptyDraft;

/** Sets an item's entry in one of the draft's maps, or takes it out. */
export function setInDraft<K extends Exclude<keyof Draft, "gaveUp">>(
  kind: ImportKind,
  part: K,
  key: string,
  value:
    | (Draft[K] extends ReadonlyMap<string, infer V> ? V : never)
    | undefined,
) {
  const draft = draftOf(kind);
  const map = new Map<string, unknown>(draft[part]);
  if (value === undefined) map.delete(key);
  else map.set(key, value);
  drafts.set(kind, { ...draft, [part]: map });
  tell();
}

export function setGaveUp(kind: ImportKind, gaveUp: boolean) {
  drafts.set(kind, { ...draftOf(kind), gaveUp });
  tell();
}

export function clearDraft(kind: ImportKind) {
  drafts.delete(kind);
  tell();
}

export const useDraft = (kind: ImportKind) =>
  useSyncExternalStore(subscribe, () => draftOf(kind));

export const runOf = (kind: ImportKind) => runs.get(kind)?.run ?? choosing;

export const stopImport = (kind: ImportKind) => {
  const own = runs.get(kind);
  if (own) own.isStopped = true;
  tell();
};

/** Until something of the imports changes, at most `ms`. */
export const changeOrAfter = (ms: number) =>
  new Promise<void>((resolve) => {
    const done = () => {
      clearTimeout(timer);
      unsubscribe();
      resolve();
    };
    const timer = setTimeout(done, ms);
    const unsubscribe = subscribe(done);
  });

function clear(kind: ImportKind) {
  runs.delete(kind);
  tell();
  activities.remove(activityOf(kind));
}

/** How many pages of a kind are open. */
const pagesOpen = { ebooks: 0, audiobooks: 0, reading: 0 };

/** What came of an import goes with the page that showed it. */
function showOn(kind: ImportKind) {
  pagesOpen[kind] += 1;
  return () => {
    pagesOpen[kind] -= 1;
    // In development React leaves and opens each page once more at its start.
    queueMicrotask(() => {
      const run = runs.get(kind)?.run;
      const isOver = run?.state === "done" || run?.state === "stopped";
      if (isOver && pagesOpen[kind] === 0) clear(kind);
    });
  };
}

/** An import, which the menu shows while it runs. */
export function useImportRun(kind: ImportKind) {
  const { t } = useTranslation("activity");
  const format = useFormat();
  const router = useRouter();
  const errorMessage = useErrorMessage();
  const run = useSyncExternalStore(subscribe, () => runOf(kind));
  const isStopping = useSyncExternalStore(
    subscribe,
    () => runs.get(kind)?.isStopped ?? false,
  );
  useEffect(() => showOn(kind), [kind]);
  return {
    run,
    /** A stop was asked for, and the book under way is not through yet. */
    isStopping,
    /** `work` ends early once `isStopped`, and reports that as its last run. */
    start(
      work: (
        report: (run: Run) => void,
        isStopped: () => boolean,
      ) => Promise<void>,
    ) {
      const own = { run: choosing, isStopped: false };
      runs.set(kind, own);
      const isOver = () => runs.get(kind) !== own;
      const titleOf = (run: Exclude<Run, { state: "choosing" }>) => {
        const came =
          run.state === "done"
            ? [
                run.added > 0 &&
                  t("newBooks", {
                    count: run.added,
                    formatted: format.number(run.added),
                  }),
                run.undecided > 0 &&
                  t("toDecide", {
                    count: run.undecided,
                    formatted: format.number(run.undecided),
                  }),
              ].filter(Boolean)
            : [];
        return came.length > 0
          ? came.join(" · ")
          : t(kind, { count: run.count, formatted: format.number(run.count) });
      };
      const report = (run: Run) => {
        if (isOver()) return;
        own.run = run;
        tell();
        const isGivenUp = run.state === "stopped" && !run.error;
        if (run.state === "choosing" || isGivenUp) {
          activities.remove(activityOf(kind));
          return;
        }
        activities.set({
          id: activityOf(kind),
          kind: "import",
          title: titleOf(run),
          covers:
            run.state === "done"
              ? run.arrived
                  .flatMap(({ coverUrl }) => coverUrl ?? [])
                  .slice(0, 4)
              : undefined,
          share: run.count === 0 ? 1 : run.done / run.count,
          waiting: 0,
          state: run.error
            ? "failed"
            : run.state === "done"
              ? "done"
              : "running",
          reason: run.error && errorMessage(run.error),
          open: () => {
            const opened = router.navigate({ to: pages[kind] });
            // The word of an ended one goes, and the focus would go with it.
            if (run.state !== "running")
              void opened.then(() => document.getElementById("main")?.focus());
          },
        });
      };
      void work(report, () => own.isStopped || isOver());
    },
    stop: () => stopImport(kind),
    /** Back to choosing. */
    clear: () => clear(kind),
  };
}

/** What else of the imports is the person's. */
export const onDropImports: (() => void)[] = [];

/** Ends the imports of the person who signs out, after the book under way. */
export function dropImports() {
  runs.clear();
  drafts.clear();
  forgetReadingImport();
  for (const drop of onDropImports) drop();
  tell();
}
