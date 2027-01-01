import { useRouter } from "@tanstack/react-router";
import { useEffect, useSyncExternalStore } from "react";
import { useTranslation } from "react-i18next";
import { useFormat } from "../../lib/format";
import { useErrorMessage } from "../../lib/use-error-message";
import { activities } from "../activity/activities";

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
      /** What broke it off. */
      error?: Error;
    };

const pages = {
  ebooks: "/settings/import-ebooks",
  audiobooks: "/settings/import-audiobooks",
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

function clear(kind: ImportKind) {
  runs.delete(kind);
  tell();
  activities.remove(activityOf(kind));
}

/** How many pages of a kind are open. */
const pagesOpen = { ebooks: 0, audiobooks: 0 };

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

/** The import of a folder, which the menu shows while it runs. */
export function useImportRun(kind: ImportKind) {
  const { t } = useTranslation("activity");
  const format = useFormat();
  const router = useRouter();
  const errorMessage = useErrorMessage();
  const run = useSyncExternalStore(
    subscribe,
    () => runs.get(kind)?.run ?? choosing,
  );
  useEffect(() => showOn(kind), [kind]);
  return {
    run,
    /** `work` ends early once `isStopped`, and reports that as its last run. */
    start(
      count: number,
      work: (
        report: (run: Run) => void,
        isStopped: () => boolean,
      ) => Promise<void>,
    ) {
      const own = { run: choosing, isStopped: false };
      runs.set(kind, own);
      const isOver = () => runs.get(kind) !== own;
      const title = t(kind, { count, formatted: format.number(count) });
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
          title,
          share: run.done / run.count,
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
    stop() {
      const own = runs.get(kind);
      if (own) own.isStopped = true;
    },
    /** Back to choosing. */
    clear: () => clear(kind),
  };
}

/** Ends the imports of the person who signs out, after the book under way. */
export function dropImports() {
  runs.clear();
  tell();
}
