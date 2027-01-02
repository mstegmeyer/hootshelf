import { actionTimes } from "@hootshelf/core";
import {
  type InfiniteData,
  type UseInfiniteQueryResult,
  useQueryClient,
} from "@tanstack/react-query";
import { type ReactNode, useEffect, useState } from "react";
import { flushSync } from "react-dom";
import { useTranslation } from "react-i18next";
import { QueryError } from "../../components/shell/error-states";
import { EmptyState } from "../../components/shell/page-header";
import { Button } from "../../components/ui/button";
import { FormError } from "../../components/ui/field";
import { Ring } from "../../components/ui/ring";
import { useToast } from "../../components/ui/toast";
import { useFormat } from "../../lib/format";
import { invalidate } from "../../lib/query-keys";
import { useErrorMessage } from "../../lib/use-error-message";
import { CoverPicker } from "../books/cover-picker";
import type { Candidate } from "../books/queries";
import { PartHeader } from "../settings/part-header";
import { useSettingsTitle } from "../settings/settings-title";
import { chosenOption, type Option } from "./choices";
import { EditionSearch } from "./edition-search";
import {
  askAgain,
  dropLookups,
  enqueue,
  type FolderItem,
  forget,
  importFolder,
  lookUp,
  lookupOf,
  offered,
  pick,
  type Source,
  want,
} from "./folder-import";
import {
  Cover,
  type Described,
  type Details,
  Question,
  ReadyRow,
  TroubleRow,
} from "./folder-rows";
import { type Group, groupOf } from "./groups";
import { ImportGroups } from "./import-groups";
import { Progress } from "./import-progress";
import { type RowLookup, withCover } from "./lookups";
import {
  clearDraft,
  draftOf,
  setInDraft,
  useDraft,
  useImportRun,
} from "./run-store";

type Found<D> = Extract<RowLookup<Candidate, D>, { state: "found" }>;

const stripLength = 12;

/**
 * What waits in an import folder, sorted by what is to be done about it, and
 * the import of what is ready.
 */
export function FolderPage<T extends FolderItem, D extends Details>({
  source,
  title,
  subtitle,
  empty,
  note,
  items,
  describe,
  sourceName,
  problemText,
  coverPicker = false,
}: {
  source: Source<T, D>;
  title: string;
  subtitle: ReactNode;
  empty: string;
  /** Stands above the groups. */
  note?: string;
  items: UseInfiniteQueryResult<
    InfiniteData<{ items: T[]; nextCursor?: string | null }>
  >;
  /** With the lookup whose details go with it, if it becomes a new book. */
  describe: (item: T, lookup: Found<D> | null) => Described;
  /** Where the details come from that a lookup goes back to. */
  sourceName: (item: T) => string;
  problemText: (code: string) => string;
  /** Whether another cover can be chosen for a new book. */
  coverPicker?: boolean;
}) {
  const { t } = useTranslation("imports");
  const { t: tCommon } = useTranslation();
  const format = useFormat();
  const toast = useToast();
  useSettingsTitle(title);
  const queryClient = useQueryClient();
  const errorMessage = useErrorMessage();
  const { kind } = source;
  const draft = useDraft(kind);
  const { run, isStopping, start, stop, clear } = useImportRun(kind);
  const { hasNextPage, isFetching, isError, fetchNextPage } = items;
  const [searching, setSearching] = useState<string | null>(null);
  const [coverOf, setCoverOf] = useState<string | null>(null);

  // The start takes the whole folder, so its pages follow by themselves. The
  // cursor differs with every page; `isFetching` alone may not be seen to
  // change when an answer comes quickly.
  const nextCursor = items.data?.pages.at(-1)?.nextCursor;
  useEffect(() => {
    if (nextCursor && !isFetching && !isError) void fetchNextPage();
  }, [nextCursor, isFetching, isError, fetchNextPage]);

  const list = (items.data?.pages.flatMap((page) => page.items) ?? []).map(
    (item) => offered(source, item, draft),
  );
  const taken = run.state === "choosing" ? null : run.taken;
  useEffect(() => {
    want(
      source,
      list.filter(
        (item) =>
          !taken?.has(item.key) && chosenOption(item, draft.chosen) === "new",
      ),
    );
  });

  const isRunning = run.state === "running";
  const groups: Record<Group, T[]> = {
    ready: [],
    decision: [],
    here: [],
    problem: [],
  };
  for (const item of list) {
    if (taken?.has(item.key) && !draft.failures.has(item.key)) continue;
    const group = draft.failures.has(item.key)
      ? "problem"
      : groupOf(item, lookupOf(draft, item.key), draft.chosen.get(item.key));
    groups[group].push(item);
  }
  const ready = groups.ready.filter(
    (item) => chosenOption(item, draft.chosen) !== "skip",
  );
  // An import that only found questions has no end of its own to show.
  const isOnlyQuestions =
    run.state === "done" &&
    run.added === 0 &&
    run.failures.length === 0 &&
    !run.error &&
    groups.decision.length > 0;
  const isEnded =
    !isOnlyQuestions && (run.state === "done" || run.state === "stopped");
  useEffect(() => {
    if (!isOnlyQuestions) return;
    clear();
    // Safari leaves it with the page's main part when a button is clicked.
    const focused = document.activeElement;
    if (focused === document.body || focused?.id === "main") {
      document
        .querySelector<HTMLElement>("[data-decision] button")
        ?.focus({ preventScroll: true });
    }
  });

  const checkAgain = () => {
    dropLookups(kind);
    clearDraft(kind);
    clear();
    void queryClient.resetQueries({ queryKey: source.queryKey });
  };

  const startImport = () => {
    if (enqueue(kind, ready, list)) return;
    start(async (report, isStopped) => {
      try {
        await importFolder(source, ready, queryClient, report, isStopped, list);
      } finally {
        await Promise.all([
          invalidate(queryClient, "catalogue"),
          queryClient.invalidateQueries({ queryKey: source.queryKey }),
        ]);
      }
    });
  };

  const viewOf = (item: T) => {
    const lookup = lookupOf<D>(draft, item.key);
    const isNew = chosenOption(item, draft.chosen) === "new";
    // Fetched details only go with a new book; a book of the library keeps its own.
    const shown = isNew && lookup?.state === "found" ? lookup : null;
    return { lookup, isNew, shown, ...describe(item, shown) };
  };

  const problemOf = (code: string) =>
    code === "edition_unanswered"
      ? t("problems.edition_unanswered")
      : problemText(code);

  /** Takes the answer, and offers to take it back. */
  const decide = (
    item: T,
    /** None leaves it to what the library has of the picked edition. */
    option: Option | undefined,
    candidate?: { pick: Candidate; candidates: Candidate[] },
  ) => {
    const { key } = item;
    const before = {
      chosen: draftOf(kind).chosen.get(key),
      lookup: draftOf(kind).lookups.get(key),
      offer: draftOf(kind).offers.get(key),
    };
    const rows = () => [
      ...document.querySelectorAll<HTMLElement>("[data-decision]"),
    ];
    // Not by the focus: Safari gives a clicked button none.
    const index = rows().findIndex((row) => row.dataset.decision === key);
    flushSync(() => {
      setSearching(null);
      setInDraft(kind, "chosen", key, option);
      if (candidate) {
        void pick(source, item, candidate.pick, candidate.candidates);
      }
    });
    const next =
      rows()[Math.max(index, 0)]?.querySelector("button") ??
      document.querySelector<HTMLElement>("[data-import]") ??
      document.querySelector<HTMLElement>("[data-group]") ??
      document.getElementById("main");
    next?.focus({ preventScroll: true });
    const now = draftOf(kind);
    const isStillOpen =
      groupOf(
        offered(source, item, now),
        lookupOf(now, key),
        now.chosen.get(key),
      ) === "decision";
    if (isStillOpen) return;
    toast({
      message: option === "skip" ? t("leftOut") : t("oneMore"),
      undo: {
        ms: actionTimes.undo,
        onClick: () => {
          setInDraft(kind, "chosen", key, before.chosen);
          if (candidate) {
            forget(kind, key, before.lookup);
            setInDraft(kind, "offers", key, before.offer);
          }
        },
      },
    });
  };

  const search = (item: T, candidates: Candidate[]) =>
    searching === item.key && (
      <EditionSearch
        book={item.book}
        candidates={candidates}
        onPick={(candidate) => {
          if (groups.decision.includes(item)) {
            const option = candidate.matches.length > 0 ? undefined : "new";
            decide(item, option, { pick: candidate, candidates });
          } else {
            setSearching(null);
            void pick(source, item, candidate, candidates);
          }
        }}
        onClose={() => setSearching(null)}
      />
    );

  const count = (
    key:
      | "groups.ready"
      | "groups.decision"
      | "groups.problem"
      | "groups.here"
      | "importMore"
      | "start",
    value: number,
  ) => t(key, { count: value, formatted: format.number(value) });

  const groupsShown = (
    <ImportGroups
      ready={{
        // One left out stays listed, so that it can be put back.
        count: groups.ready.length,
        title: count("groups.ready", ready.length),
        strip: (
          <div className="flex flex-wrap items-end gap-2">
            {ready.slice(0, stripLength).map((item) => (
              <span key={item.key} className="relative">
                <Cover id={item.key} {...viewOf(item)} />
                {lookupOf(draft, item.key)?.state === "fetching" && (
                  <span className="absolute right-0.5 bottom-0.5 rounded-full bg-surface p-0.5">
                    <Ring phase="working" />
                  </span>
                )}
              </span>
            ))}
            {ready.length > stripLength && (
              <span className="text-ink-muted text-sm">
                +{format.number(ready.length - stripLength)}
              </span>
            )}
          </div>
        ),
        rows: groups.ready.map((item) => {
          const view = viewOf(item);
          return (
            <ReadyRow
              key={item.key}
              item={item}
              view={view}
              option={chosenOption(item, draft.chosen)}
              onOption={(option) =>
                setInDraft(kind, "chosen", item.key, option)
              }
              onCover={
                coverPicker && view.shown
                  ? () => setCoverOf(item.key)
                  : undefined
              }
              onChoose={() => setSearching(item.key)}
              sourceName={sourceName(item)}
              onFetch={() => {
                void lookUp(source, item).then((found) => {
                  if (found?.state === "unsure") setSearching(item.key);
                });
              }}
              onRevert={() => forget(kind, item.key)}
            >
              {search(
                item,
                view.lookup && "candidates" in view.lookup
                  ? view.lookup.candidates
                  : [],
              )}
            </ReadyRow>
          );
        }),
      }}
      decisions={{
        count: groups.decision.length,
        title: count("groups.decision", groups.decision.length),
        rows: groups.decision.map((item) => {
          const lookup = lookupOf<D>(draft, item.key);
          return (
            <Question
              key={item.key}
              item={item}
              described={describe(item, null)}
              lookup={lookup}
              formats={source.formatsOf(item)}
              onDecide={(option, candidate) => decide(item, option, candidate)}
              onChoose={() => setSearching(item.key)}
            >
              {search(
                item,
                lookup?.state === "unsure" ? lookup.candidates : [],
              )}
            </Question>
          );
        }),
      }}
      problems={{
        count: groups.problem.length,
        title: count("groups.problem", groups.problem.length),
        rows: groups.problem.map((item) => {
          const code =
            draft.failures.get(item.key)?.problem.code ?? item.problem?.code;
          return (
            <TroubleRow
              key={item.key}
              described={describe(item, null)}
              text={problemOf(code ?? "other")}
            />
          );
        }),
        again: (
          <Button
            variant="secondary"
            pending={items.isRefetching}
            blocked={isRunning}
            onClick={() => {
              // The list stays, and with it the button and its focus.
              for (const { key } of groups.problem) {
                setInDraft(kind, "failures", key, undefined);
              }
              void items.refetch();
            }}
          >
            {t("checkAgain")}
          </Button>
        ),
      }}
      here={{
        count: groups.here.length,
        title: count("groups.here", groups.here.length),
        rows: groups.here.map((item) => (
          <TroubleRow
            key={item.key}
            described={describe(item, null)}
            text={problemText("duplicate_file")}
            bookId={
              "duplicateOf" in item ? (item.duplicateOf as string | null) : null
            }
          />
        )),
      }}
      button={
        !isEnded &&
        ready.length > 0 && (
          <div>
            <Button
              data-import
              size="big"
              blocked={hasNextPage}
              pending={isRunning && isStopping}
              onClick={startImport}
            >
              {count(isRunning ? "importMore" : "start", ready.length)}
            </Button>
          </div>
        )
      }
    />
  );

  const covered = coverOf ? list.find((item) => item.key === coverOf) : null;
  const coverLookup = covered
    ? (lookupOf<D>(draft, covered.key) as Found<D> | undefined)
    : undefined;

  return (
    <>
      <PartHeader title={title} subtitle={subtitle} />
      {run.state !== "choosing" && !isOnlyQuestions && (
        <Progress
          run={run}
          error={run.error ? errorMessage(run.error) : null}
          onStop={stop}
          rest={list.filter(({ key }) => !run.taken.has(key)).length}
          undecided={groups.decision.length}
          problemText={problemOf}
          onRest={() => {
            clear();
            void items.refetch();
          }}
          onCheckAgain={checkAgain}
        />
      )}
      {isEnded ? null : items.isLoadingError ? (
        <QueryError error={items.error} onRetry={checkAgain} />
      ) : items.isPending ? (
        <p className="text-ink-muted text-sm">{t("reading")}</p>
      ) : list.length === 0 && !isRunning ? (
        <EmptyState>
          <p>{empty}</p>
          <Button
            variant="secondary"
            className="mt-4"
            // Not `checkAgain`: clearing the list would take the button away.
            onClick={() => void items.refetch()}
            pending={items.isFetching}
          >
            {t("checkAgain")}
          </Button>
          {items.error && !items.isFetching && (
            <div className="mt-3">
              <FormError>{errorMessage(items.error)}</FormError>
            </div>
          )}
        </EmptyState>
      ) : (
        <>
          {hasNextPage &&
            (isError ? (
              <QueryError
                error={items.error}
                onRetry={() => void fetchNextPage()}
                className="mb-3"
              />
            ) : (
              <p className="mb-3 text-ink-muted text-sm">{t("reading")}</p>
            ))}
          {draft.gaveUp && (
            <div className="mb-3 flex flex-wrap items-center gap-2 text-sm">
              <p>{t("fetch.unavailable")}</p>
              <Button
                variant="secondary"
                size="small"
                onClick={() => askAgain(kind)}
              >
                {tCommon("errors.retry")}
              </Button>
            </div>
          )}
          {note && <p className="mb-3 text-ink-muted text-sm">{note}</p>}
          {groupsShown}
        </>
      )}
      {covered && coverLookup?.state === "found" && (
        <CoverPicker
          open
          onOpenChange={() => setCoverOf(null)}
          isbns={coverLookup.coverIsbn ? [coverLookup.coverIsbn] : []}
          language={coverLookup.details.language ?? null}
          title={coverLookup.details.title ?? covered.book.title}
          authors={coverLookup.details.authors ?? covered.book.authors}
          currentCover={currentCoverOf(describe(covered, null), coverLookup)}
          picked={coverLookup.cover}
          canUpload={false}
          onUse={(next) => {
            setInDraft(
              kind,
              "lookups",
              covered.key,
              withCover(
                coverLookup as never,
                next && "url" in next ? next : undefined,
              ) as never,
            );
            setCoverOf(null);
          }}
        />
      )}
    </>
  );
}

/** The cover the row has unless the user chooses another. */
function currentCoverOf(
  own: Described,
  lookup: Found<{ coverUrl: string | null }>,
) {
  const previewUrl = lookup.coverPreviewUrl ?? own.coverUrl;
  return previewUrl ? { previewUrl, url: lookup.details.coverUrl } : null;
}
