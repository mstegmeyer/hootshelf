import {
  type InfiniteData,
  type UseInfiniteQueryResult,
  useQueryClient,
} from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import type { LucideIcon } from "lucide-react";
import { Fragment, type ReactNode, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { QueryError } from "../../components/shell/error-states";
import { EmptyState, PageHeader } from "../../components/shell/page-header";
import { Button, buttonVariants } from "../../components/ui/button";
import { FormError } from "../../components/ui/field";
import { Select } from "../../components/ui/select";
import { useDocumentTitle } from "../../lib/document-title";
import { useFormat } from "../../lib/format";
import { invalidate } from "../../lib/query-keys";
import { useErrorMessage } from "../../lib/use-error-message";
import { CoverButton } from "../books/cover-picker";
import {
  type Choice,
  choicesOf,
  chosenOption,
  type Details,
  type Option,
  runImport,
} from "./choices";

type Problem = { code: string };
type Failure = { key: string; title: string; problem: Problem };
type Result = { key: string; bookId: string | null; error: Problem | null };

/** What the pages need of an item, whatever kind of file it is. */
type BatchItem = {
  key: string;
  book: {
    title: string;
    authors: string[];
    series: { name: string; position: number | null } | null;
  };
  coverUrl: string | null;
  matches: { book: { id: string; title: string } }[];
  proposal: "new" | "attach" | "skip";
  bookId: string | null;
};

type Run =
  | { state: "choosing" }
  | {
      state: "running" | "stopped" | "done";
      count: number;
      done: number;
      added: number;
      failures: Failure[];
    };

/**
 * What waits in the import folder as a list with a choice for each item, and
 * the import of what is chosen.
 */
export function BatchPage<
  T extends BatchItem,
  D extends { coverUrl: string | null; title?: string } = Details,
>({
  title,
  subtitle,
  empty,
  note,
  items,
  details,
  send,
  onCheckAgain,
  problemText,
  tools,
  isBusy = false,
  renderItem,
}: {
  title: string;
  subtitle: ReactNode;
  empty: string;
  /** Stands above the list. */
  note?: string;
  items: UseInfiniteQueryResult<
    InfiniteData<{ items: T[]; nextCursor?: string | null }>
  >;
  /** Fetched details to send for new books. */
  details?: ReadonlyMap<string, D>;
  send: (choice: Choice<D>, item: T) => Promise<Result | undefined>;
  onCheckAgain: () => void;
  problemText: (code: string) => string;
  /** What stands above the list, given the items that become new books. */
  tools?: (newBooks: T[]) => ReactNode;
  /** Whether the import has to wait for something the page does. */
  isBusy?: boolean;
  renderItem: (
    item: T,
    option: Option,
    onChange: (option: Option) => void,
  ) => ReactNode;
}) {
  const { t } = useTranslation("imports");
  useDocumentTitle(title);
  const queryClient = useQueryClient();
  const errorMessage = useErrorMessage();
  const { hasNextPage, isFetching, isError, fetchNextPage } = items;
  const [chosen, setChosen] = useState(new Map<string, Option>());
  const [run, setRun] = useState<Run>({ state: "choosing" });
  const [error, setError] = useState<Error | null>(null);
  const stop = useRef(false);

  // The start takes the whole folder, so its pages follow by themselves. The
  // cursor differs with every page; `isFetching` alone may not be seen to
  // change when an answer comes quickly.
  const nextCursor = items.data?.pages.at(-1)?.nextCursor;
  useEffect(() => {
    if (nextCursor && !isFetching && !isError) void fetchNextPage();
  }, [nextCursor, isFetching, isError, fetchNextPage]);

  const list = items.data?.pages.flatMap((page) => page.items) ?? [];
  const choices = choicesOf(list, chosen, details);
  const canStart = choices.length > 0 && !hasNextPage && !isBusy;

  const checkAgain = () => {
    setChosen(new Map());
    setRun({ state: "choosing" });
    setError(null);
    onCheckAgain();
  };

  const start = async (choices: Choice<D>[]) => {
    stop.current = false;
    setError(null);
    const titles = new Map(
      list.map((item) => [
        item.key,
        details?.get(item.key)?.title ?? item.book.title,
      ]),
    );
    let progress = {
      count: choices.length,
      done: 0,
      added: 0,
      failures: [] as Failure[],
    };
    setRun({ state: "running", ...progress });
    try {
      const finished = await runImport(
        choices,
        async (choice) => {
          const item = list.find(({ key }) => key === choice.key);
          return item && send(choice, item);
        },
        (result, done) => {
          progress = {
            ...progress,
            done,
            added: progress.added + (result?.bookId ? 1 : 0),
            failures:
              result?.error && result.key
                ? [
                    ...progress.failures,
                    {
                      key: result.key,
                      title: titles.get(result.key) ?? result.key,
                      problem: result.error,
                    },
                  ]
                : progress.failures,
          };
          setRun({ state: "running", ...progress });
        },
        () => stop.current,
      );
      setRun({ state: finished ? "done" : "stopped", ...progress });
    } catch (caught) {
      setError(caught as Error);
      setRun({ state: "stopped", ...progress });
    } finally {
      await invalidate(queryClient, "catalogue");
    }
  };

  return (
    <>
      <PageHeader
        title={title}
        subtitle={subtitle}
        actions={
          run.state === "choosing" ? (
            list.length > 0 && (
              <Button disabled={!canStart} onClick={() => void start(choices)}>
                {t("start", { count: choices.length })}
              </Button>
            )
          ) : run.state === "running" ? undefined : (
            <Button variant="secondary" onClick={checkAgain}>
              {t("checkAgain")}
            </Button>
          )
        }
      />
      {run.state === "choosing" ? (
        items.isLoadingError ? (
          <QueryError error={items.error} onRetry={checkAgain} />
        ) : items.isPending ? (
          <p className="text-ink-muted text-sm">{t("reading")}</p>
        ) : list.length === 0 ? (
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
            {!hasNextPage &&
              tools?.(
                list.filter((item) => chosenOption(item, chosen) === "new"),
              )}
            <ul className="overflow-hidden rounded-xl border border-border bg-surface">
              {list.map((item) => (
                <Fragment key={item.key}>
                  {renderItem(item, chosenOption(item, chosen), (option) =>
                    setChosen((current) =>
                      new Map(current).set(item.key, option),
                    ),
                  )}
                </Fragment>
              ))}
            </ul>
            <div className="mt-4 flex flex-wrap items-center justify-end gap-3">
              {choices.length === 0 && (
                <span className="text-ink-muted text-sm">
                  {t("nothingChosen")}
                </span>
              )}
              <Button disabled={!canStart} onClick={() => void start(choices)}>
                {t("start", { count: choices.length })}
              </Button>
            </div>
          </>
        )
      ) : (
        <Progress
          run={run}
          error={error && errorMessage(error)}
          problemText={problemText}
          onStop={() => {
            stop.current = true;
          }}
        />
      )}
    </>
  );
}

/** An item of the list: what it would become, and the choice of what to do. */
export function BatchRow({
  item,
  icon: Icon,
  coverUrl = item.coverUrl,
  onCover,
  title,
  badge,
  lines,
  problem,
  action,
  isFixed,
  option,
  onChange,
}: {
  item: BatchItem;
  icon: LucideIcon;
  coverUrl?: string | null;
  /** Makes the cover a button to choose another. */
  onCover?: () => void;
  title: string;
  badge?: string;
  lines: string[];
  problem?: ReactNode;
  /** A button beside the choice. */
  action?: ReactNode;
  /** Whether nothing but skipping it is possible. */
  isFixed: boolean;
  option: Option;
  onChange: (option: Option) => void;
}) {
  const { t } = useTranslation("imports");
  const cover = (
    <div className="flex h-[60px] w-10 shrink-0 items-center justify-center overflow-hidden rounded bg-sidebar">
      {coverUrl ? (
        <img
          src={coverUrl}
          alt=""
          loading="lazy"
          className="h-full w-full object-cover"
        />
      ) : (
        <Icon aria-hidden size={18} className="text-ink-muted" />
      )}
    </div>
  );
  return (
    <li className="flex flex-wrap items-center gap-x-4 gap-y-2 border-border border-t px-4 py-3 first:border-t-0">
      {onCover ? (
        <CoverButton
          label={item.book.title}
          onClick={onCover}
          badgeClassName="-right-1.5 -bottom-1.5 size-5"
        >
          {cover}
        </CoverButton>
      ) : (
        cover
      )}
      <div className="min-w-0 flex-1 basis-48">
        <div className="flex items-center gap-2">
          <span className="truncate font-semibold text-sm">{title}</span>
          {badge && (
            <span className="shrink-0 rounded-full bg-accent-tint px-2 font-medium text-accent-hover text-xs leading-[18px]">
              {badge}
            </span>
          )}
        </div>
        {lines.map((line) => (
          <p
            key={line}
            className="truncate text-[13px] text-ink-muted leading-[18px]"
          >
            {line}
          </p>
        ))}
        {problem}
      </div>
      {action}
      <Select
        aria-label={t("actionLabel", { title: item.book.title })}
        className="w-full sm:w-64"
        value={option}
        disabled={isFixed}
        onChange={(event) => onChange(event.target.value as Option)}
      >
        <option value="new">{t("actions.new")}</option>
        {item.matches.map((match) => (
          <option key={match.book.id} value={`attach:${match.book.id}`}>
            {t("actions.attach", { title: match.book.title })}
          </option>
        ))}
        <option value="skip">{t("actions.skip")}</option>
      </Select>
    </li>
  );
}

/** Authors and series in one line, as far as they are known. */
export function useBookLine() {
  const { t } = useTranslation("imports");
  const format = useFormat();
  return ({ authors, series }: Pick<BatchItem["book"], "authors" | "series">) =>
    [
      authors.length > 0 ? format.list(authors) : null,
      series
        ? series.position === null
          ? series.name
          : t("series", {
              name: series.name,
              position: format.number(series.position),
            })
        : null,
    ]
      .filter((text) => text !== null)
      .join(" · ");
}

function Progress({
  run,
  error,
  problemText,
  onStop,
}: {
  run: Exclude<Run, { state: "choosing" }>;
  error: string | null;
  problemText: (code: string) => string;
  onStop: () => void;
}) {
  const { t } = useTranslation("imports");
  const percent =
    run.count === 0 ? 100 : Math.floor((run.done / run.count) * 100);
  const label = t("progress", { done: run.done, count: run.count });

  return (
    <div className="flex flex-col gap-4 rounded-xl border border-border bg-surface p-4">
      <div
        role="progressbar"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={percent}
        className="h-2 overflow-hidden rounded-full bg-sidebar"
      >
        <div
          className="h-full bg-accent transition-[width] duration-(--d-settle) ease-settle"
          style={{ width: `${percent}%` }}
        />
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3 text-[13px] text-ink-muted leading-[18px]">
        <span>{label}</span>
        {run.state === "running" && (
          <Button variant="secondary" onClick={onStop}>
            {t("stop")}
          </Button>
        )}
      </div>
      {error && <FormError>{error}</FormError>}
      {run.state !== "running" && (
        <div className="flex flex-col gap-2 text-sm">
          {run.state === "stopped" && <p>{t("stopped")}</p>}
          <p>{t("done", { count: run.added })}</p>
          {run.failures.length > 0 && (
            <>
              <p>{t("failed", { count: run.failures.length })}</p>
              <ul className="list-disc pl-5">
                {run.failures.map((failure) => (
                  <li key={failure.key}>
                    {failure.title}: {problemText(failure.problem.code)}
                  </li>
                ))}
              </ul>
            </>
          )}
          <div>
            <Link to="/library" className={buttonVariants()}>
              {t("toLibrary")}
            </Link>
          </div>
        </div>
      )}
    </div>
  );
}
