import { actionTimes, formatPath } from "@hootshelf/core";
import {
  type InfiniteData,
  type UseInfiniteQueryResult,
  useQueryClient,
} from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { type ReactNode, useEffect, useState } from "react";
import { flushSync } from "react-dom";
import { useTranslation } from "react-i18next";
import { QueryError } from "../../components/shell/error-states";
import { EmptyState } from "../../components/shell/page-header";
import { Button, buttonVariants } from "../../components/ui/button";
import { FormError } from "../../components/ui/field";
import { Ring } from "../../components/ui/ring";
import { useToast } from "../../components/ui/toast";
import { useFormat } from "../../lib/format";
import { invalidate } from "../../lib/query-keys";
import { useErrorMessage } from "../../lib/use-error-message";
import { BookCover } from "../books/book-cover";
import { CoverButton, CoverPicker } from "../books/cover-picker";
import type { BookMatch, Candidate } from "../books/queries";
import { PartHeader } from "../settings/part-header";
import { useSettingsTitle } from "../settings/settings-title";
import { chosenOption, type Option } from "./choices";
import { type Answer, DecisionRow } from "./decision-row";
import { EditionSearch } from "./edition-search";
import {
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
import { type Group, groupOf } from "./groups";
import { ImportGroups } from "./import-groups";
import { FetchButton, LookupStatus } from "./lookup-tools";
import { type RowLookup, withCover } from "./lookups";
import {
  type Arrived,
  clearDraft,
  draftOf,
  type Run,
  setInDraft,
  useDraft,
  useImportRun,
} from "./run-store";

type Details = {
  coverUrl: string | null;
  title?: string;
  subtitle?: string | null;
  authors?: string[];
  language?: string | null;
};

/** How an item reads in the list of what is ready. */
export type Described = {
  title: string;
  authors: string[];
  lines: string[];
  coverUrl: string | null;
  badge?: string;
};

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
  const format = useFormat();
  const toast = useToast();
  useSettingsTitle(title);
  const queryClient = useQueryClient();
  const errorMessage = useErrorMessage();
  const { kind } = source;
  const draft = useDraft(kind);
  const { run, start, stop, clear } = useImportRun(kind);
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
  useEffect(() => {
    want(
      source,
      list.filter((item) => chosenOption(item, draft.chosen) === "new"),
    );
  });

  const isRunning = run.state === "running";
  const isEnded = run.state === "done" || run.state === "stopped";
  const taken = run.state === "choosing" ? null : run.taken;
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

  const checkAgain = () => {
    dropLookups(kind);
    clearDraft(kind);
    clear();
    void queryClient.resetQueries({ queryKey: source.queryKey });
  };

  const startImport = () => {
    if (enqueue(kind, ready)) return;
    start(async (report, isStopped) => {
      try {
        await importFolder(source, ready, queryClient, report, isStopped);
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

  /** Takes the answer, and offers to take it back. */
  const decide = (
    item: T,
    option: Option,
    candidate?: { pick: Candidate; candidates: Candidate[] },
  ) => {
    const { key } = item;
    const before = {
      chosen: draftOf(kind).chosen.get(key),
      lookup: draftOf(kind).lookups.get(key),
      offer: draftOf(kind).offers.get(key),
    };
    flushSync(() => {
      setSearching(null);
      setInDraft(kind, "chosen", key, option);
      if (candidate) {
        void pick(source, item, candidate.pick, candidate.candidates);
      }
    });
    document
      .querySelector<HTMLElement>("[data-decision] button, [data-import]")
      ?.focus({ preventScroll: true });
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

  const cover = (
    id: string,
    { title, authors, coverUrl }: Omit<Described, "lines">,
    size: "small" | "spine" = "small",
  ) => (
    <BookCover
      id={id}
      title={title}
      authors={authors}
      imageUrl={coverUrl}
      size={size}
      className="shrink-0"
    />
  );

  const search = (item: T, candidates: Candidate[]) =>
    searching === item.key && (
      <EditionSearch
        book={item.book}
        candidates={candidates}
        onPick={(candidate) => {
          if (groups.decision.includes(item)) {
            decide(item, "new", { pick: candidate, candidates });
          } else {
            setSearching(null);
            void pick(source, item, candidate, candidates);
          }
        }}
        onClose={() => setSearching(null)}
      />
    );

  const readyRow = (item: T) => {
    const view = viewOf(item);
    const option = chosenOption(item, draft.chosen);
    const isLeftOut = option === "skip";
    const attached =
      option !== "new" && !isLeftOut
        ? item.matches.find((match) => `attach:${match.book.id}` === option)
        : undefined;
    const set = (option: Option | undefined) =>
      setInDraft(kind, "chosen", item.key, option);
    const candidates =
      view.lookup && "candidates" in view.lookup ? view.lookup.candidates : [];
    const picture = cover(item.key, view);
    return (
      <li
        key={item.key}
        aria-label={view.title}
        className="flex flex-wrap items-center gap-x-4 gap-y-2 border-border border-t px-4 py-3 first:border-t-0"
      >
        {coverPicker && view.shown ? (
          <CoverButton
            label={item.book.title}
            onClick={() => setCoverOf(item.key)}
            badgeClassName="-right-1.5 -bottom-1.5 size-5"
          >
            {picture}
          </CoverButton>
        ) : (
          picture
        )}
        <div className="min-w-0 flex-1 basis-48">
          <div className="flex items-center gap-2">
            <span className="truncate font-semibold text-sm">{view.title}</span>
            {view.badge && (
              <span className="shrink-0 rounded-full bg-accent-tint px-2 font-medium text-accent-hover text-xs leading-[18px]">
                {view.badge}
              </span>
            )}
          </div>
          {view.lines.map((line) => (
            <p
              key={line}
              className="truncate text-[13px] text-ink-muted leading-[18px]"
            >
              {line}
            </p>
          ))}
          {attached && (
            <p className="text-[13px] leading-[18px]">
              {t("actions.attach", { title: attached.book.title })}
            </p>
          )}
          {isLeftOut && (
            <p className="text-[13px] leading-[18px]">{t("leftOut")}</p>
          )}
          {view.isNew && view.lookup && (
            <LookupStatus
              lookup={view.lookup}
              title={item.book.title}
              onChoose={() => setSearching(item.key)}
            />
          )}
        </div>
        <div className="ml-auto flex flex-wrap items-center gap-1">
          {view.isNew && !item.problem && (
            <FetchButton
              title={item.book.title}
              source={sourceName(item)}
              isFetched={view.shown !== null}
              isFetching={view.lookup?.state === "fetching"}
              onFetch={() => {
                void lookUp(source, item).then((found) => {
                  if (found?.state === "unsure") setSearching(item.key);
                });
              }}
              onRevert={() => forget(kind, item.key)}
            />
          )}
          {attached && (
            <Button variant="ghost" size="small" onClick={() => set("new")}>
              {t("itsNew")}
            </Button>
          )}
          <Button
            variant="ghost"
            size="small"
            aria-label={`${t(isLeftOut ? "putBack" : "leaveOut")}: ${view.title}`}
            onClick={() => set(isLeftOut ? undefined : "skip")}
          >
            {t(isLeftOut ? "putBack" : "leaveOut")}
          </Button>
        </div>
        {search(item, candidates)}
      </li>
    );
  };

  const matchAnswer = (item: T, match: BookMatch): Answer => {
    const place = match.copies.find((copy) => copy.location)?.location;
    return {
      key: `attach:${match.book.id}`,
      label: match.book.title,
      sub: place ? t("addTo", { place: formatPath(place.path) }) : t("addToIt"),
      cover: cover(match.book.id, match.book),
      onClick: () => decide(item, `attach:${match.book.id}`),
    };
  };

  const decisionRow = (item: T) => {
    const lookup = lookupOf<D>(draft, item.key);
    const candidates = lookup?.state === "unsure" ? lookup.candidates : [];
    const isTaken = item.problem?.code === "format_exists";
    const taken = isTaken ? item.matches[0]?.book : undefined;
    const described = describe(item, null);
    const leave = {
      key: "skip",
      label: t("leaveOut"),
      onClick: () => decide(item, "skip"),
    };
    const answers: Answer[] = [
      ...(isTaken ? [] : item.matches.map((match) => matchAnswer(item, match))),
      ...candidates.map((candidate) => ({
        key: `${candidate.isbn13 ?? candidate.title}/${candidate.publisher}`,
        label: candidate.title,
        sub: [
          candidate.authors.join(", "),
          candidate.publisher,
          candidate.publishedYear,
          candidate.isbn13,
        ]
          .filter(Boolean)
          .join(" · "),
        cover: cover(candidate.isbn13 ?? candidate.title, {
          title: candidate.title,
          authors: candidate.authors,
          coverUrl: candidate.coverPreviewUrl,
        }),
        onClick: () => decide(item, "new", { pick: candidate, candidates }),
      })),
      {
        key: "new",
        label: t("itsNew"),
        onClick: () => decide(item, "new"),
      },
      leave,
      ...(isTaken
        ? []
        : [
            {
              key: "look",
              label: t("lookFor"),
              onClick: () => setSearching(item.key),
            },
          ]),
    ];
    return (
      <DecisionRow
        key={item.key}
        title={described.title}
        question={t(isTaken ? "hereAlready" : "couldBe", {
          title: [described.title, ...described.lines].join(" · "),
        })}
        answers={answers}
      >
        {lookup?.state === "unsure" && lookup.otherBook && (
          <p className="text-[13px] leading-[18px]">
            {t("fetch.otherBook", { title: lookup.otherBook })}
          </p>
        )}
        {taken && (
          <p className="text-sm">
            <Link to="/books/$bookId" params={{ bookId: taken.id }}>
              {t("replaceFile", { title: taken.title })}
            </Link>
          </p>
        )}
        {search(item, candidates)}
      </DecisionRow>
    );
  };

  const troubleRow = (item: T, text: string, bookId?: string | null) => (
    <li
      key={item.key}
      aria-label={describe(item, null).title}
      className="flex flex-col border-border border-t px-4 py-3 text-sm first:border-t-0"
    >
      <span className="font-semibold">{describe(item, null).title}</span>
      <span className="break-words text-[13px] text-ink-muted leading-[18px]">
        {describe(item, null).lines.join(" · ")}
      </span>
      <span>
        {text}
        {bookId && (
          <>
            {" "}
            <Link to="/books/$bookId" params={{ bookId }}>
              {t("openBook")}
            </Link>
          </>
        )}
      </span>
    </li>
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
                {cover(item.key, viewOf(item))}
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
        rows: groups.ready.map(readyRow),
      }}
      decisions={{
        count: groups.decision.length,
        title: count("groups.decision", groups.decision.length),
        rows: groups.decision.map(decisionRow),
      }}
      problems={{
        count: groups.problem.length,
        title: count("groups.problem", groups.problem.length),
        rows: groups.problem.map((item) => {
          const code =
            draft.failures.get(item.key)?.problem.code ?? item.problem?.code;
          return troubleRow(item, problemText(code ?? "other"));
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
        rows: groups.here.map((item) =>
          troubleRow(
            item,
            problemText("duplicate_file"),
            "duplicateOf" in item ? (item.duplicateOf as string | null) : null,
          ),
        ),
      }}
      button={
        !isEnded &&
        ready.length > 0 && (
          <div>
            <Button
              data-import
              size="big"
              blocked={hasNextPage}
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
      {run.state !== "choosing" && (
        <Progress
          run={run}
          error={run.error ? errorMessage(run.error) : null}
          onStop={stop}
          rest={list.filter(({ key }) => !run.taken.has(key)).length}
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

/** Takes the focus that a button leaves behind which is gone. */
const takeLostFocus = (element: HTMLElement | null) => {
  if (element && document.activeElement === document.body) {
    element.focus({ preventScroll: true });
  }
};

function Covers({ books }: { books: Arrived[] }) {
  return (
    <ul className="flex flex-wrap gap-2">
      {books.map((book) => (
        <li key={book.key} className="animate-pop">
          <BookCover
            id={book.bookId}
            title={book.title}
            authors={book.authors}
            imageUrl={book.coverUrl}
            size="small"
          />
          <span className="sr-only">{book.title}</span>
        </li>
      ))}
    </ul>
  );
}

function Progress({
  run,
  error,
  rest,
  onStop,
  onRest,
  onCheckAgain,
}: {
  run: Exclude<Run, { state: "choosing" }>;
  error: string | null;
  /** How many items are left in the folder. */
  rest: number;
  onStop: () => void;
  onRest: () => void;
  onCheckAgain: () => void;
}) {
  const { t } = useTranslation("imports");
  const format = useFormat();
  if (run.state === "running") {
    const percent =
      run.count === 0 ? 100 : Math.floor((run.done / run.count) * 100);
    const label = t("progress", { done: run.done, count: run.count });
    return (
      <div className="mb-6 flex flex-col gap-3 rounded-xl border border-border bg-surface p-4">
        <div
          role="progressbar"
          aria-label={label}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={percent}
          className="h-2 overflow-hidden rounded-full bg-chip"
        >
          <div
            className="h-full bg-accent transition-[width] duration-(--d-settle) ease-settle"
            style={{ width: `${percent}%` }}
          />
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3 text-[13px] text-ink-muted leading-[18px]">
          <span>{label}</span>
          <Button ref={takeLostFocus} variant="secondary" onClick={onStop}>
            {t("stop")}
          </Button>
        </div>
        <Covers books={run.arrived} />
      </div>
    );
  }
  return (
    <div className="mb-6 flex flex-col gap-3 rounded-xl border border-border bg-surface p-5">
      <h3 ref={takeLostFocus} tabIndex={-1} className="font-serif text-section">
        {t("arrived", {
          count: run.added,
          formatted: format.number(run.added),
        })}
      </h3>
      {run.state === "stopped" && <p>{t("stopped")}</p>}
      {error && <FormError>{error}</FormError>}
      {run.failures.length > 0 && (
        <p>{t("failed", { count: run.failures.length })}</p>
      )}
      <Covers books={run.arrived} />
      <div className="flex flex-wrap gap-2">
        {run.added > 0 && (
          <Link to="/library" className={buttonVariants()}>
            {t("lookAtThem")}
          </Link>
        )}
        <Button variant="secondary" onClick={rest ? onRest : onCheckAgain}>
          {t(rest ? "backToRest" : "checkAgain")}
        </Button>
      </div>
    </div>
  );
}
