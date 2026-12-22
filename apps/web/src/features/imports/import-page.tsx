import { useInfiniteQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { BookOpen, LoaderCircle, RefreshCw, Undo2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { QueryError } from "../../components/shell/error-states";
import { EmptyState, PageHeader } from "../../components/shell/page-header";
import { Button, buttonVariants } from "../../components/ui/button";
import { FormError } from "../../components/ui/field";
import { Select } from "../../components/ui/select";
import { ApiError } from "../../lib/api";
import { useDocumentTitle } from "../../lib/document-title";
import { useFormat } from "../../lib/format";
import { invalidate } from "../../lib/query-keys";
import { useErrorMessage } from "../../lib/use-error-message";
import { lookupIsbn } from "../books/queries";
import {
  type Choice,
  choicesOf,
  chosenOption,
  type Details,
  fetchedDetails,
  type Option,
  runImport,
} from "./choices";
import { type BatchItem, batchQuery, importItems } from "./queries";

type Problem = { code: string; message: string };

/** Details fetched for a row, with the cover a browser can show. */
type Fetched = { details: Details; coverPreviewUrl: string | null };
type Failure = { key: string; title: string; problem: Problem };

const knownProblems = [
  "duplicate_file",
  "format_exists",
  "unsupported_file",
  "unreadable_file",
  "file_too_large",
  "isbn_taken",
  "not_found",
] as const;

function useProblemText() {
  const { t } = useTranslation("imports");
  return (problem: Problem) =>
    t(
      `problems.${
        (knownProblems as readonly string[]).includes(problem.code)
          ? (problem.code as (typeof knownProblems)[number])
          : "other"
      }`,
    );
}

type Run =
  | { state: "choosing" }
  | {
      state: "running" | "stopped" | "done";
      count: number;
      done: number;
      added: number;
      failures: Failure[];
    };

export function ImportPage() {
  const { t } = useTranslation("imports");
  useDocumentTitle(t("title"));
  const queryClient = useQueryClient();
  const errorMessage = useErrorMessage();
  const items = useInfiniteQuery(batchQuery);
  const { hasNextPage, isFetching, isError, fetchNextPage } = items;
  const [chosen, setChosen] = useState(new Map<string, Option>());
  const [fetched, setFetched] = useState(new Map<string, Fetched>());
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
  const choices = choicesOf(
    list,
    chosen,
    new Map([...fetched].map(([key, { details }]) => [key, details])),
  );

  const checkAgain = () => {
    setChosen(new Map());
    setFetched(new Map());
    setRun({ state: "choosing" });
    setError(null);
    void queryClient.resetQueries({ queryKey: batchQuery.queryKey });
  };

  const start = async (choices: Choice[]) => {
    stop.current = false;
    setError(null);
    const titles = new Map(
      list.map((item) => [
        item.key,
        fetched.get(item.key)?.details.title ?? item.book.title,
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
        async (choice) => (await importItems([choice]))[0],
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
        title={t("title")}
        subtitle={t("subtitle")}
        actions={
          run.state === "choosing" ? (
            list.length > 0 && (
              <Button
                disabled={choices.length === 0 || hasNextPage}
                onClick={() => void start(choices)}
              >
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
            <p>{t("empty")}</p>
            <Button
              variant="secondary"
              className="mt-4"
              onClick={checkAgain}
              disabled={items.isFetching}
            >
              {t("checkAgain")}
            </Button>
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
            <ul className="overflow-hidden rounded-xl border border-border bg-surface">
              {list.map((item) => (
                <ItemRow
                  key={item.key}
                  item={item}
                  option={chosenOption(item, chosen)}
                  onChange={(option) =>
                    setChosen((current) =>
                      new Map(current).set(item.key, option),
                    )
                  }
                  fetched={fetched.get(item.key) ?? null}
                  onFetched={(found) =>
                    setFetched((current) => {
                      const next = new Map(current);
                      if (found) next.set(item.key, found);
                      else next.delete(item.key);
                      return next;
                    })
                  }
                />
              ))}
            </ul>
            <div className="mt-4 flex flex-wrap items-center justify-end gap-3">
              {choices.length === 0 && (
                <span className="text-ink-muted text-sm">
                  {t("nothingChosen")}
                </span>
              )}
              <Button
                disabled={choices.length === 0 || hasNextPage}
                onClick={() => void start(choices)}
              >
                {t("start", { count: choices.length })}
              </Button>
            </div>
          </>
        )
      ) : (
        <Progress
          run={run}
          error={error && errorMessage(error)}
          onStop={() => {
            stop.current = true;
          }}
        />
      )}
    </>
  );
}

function ItemRow({
  item,
  option,
  onChange,
  fetched,
  onFetched,
}: {
  item: BatchItem;
  option: Option;
  onChange: (option: Option) => void;
  fetched: Fetched | null;
  onFetched: (found: Fetched | null) => void;
}) {
  const { t } = useTranslation("imports");
  const format = useFormat();
  const problemText = useProblemText();
  const [fetching, setFetching] = useState(false);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const readable = item.files.every((file) => file.format !== null);
  const [isbn] = item.book.isbns;
  // Fetched details only go with a new book; a book of the library keeps its own.
  const shown = option === "new" ? fetched : null;
  const book = shown
    ? {
        title: shown.details.title,
        subtitle: shown.details.subtitle,
        authors: shown.details.authors,
        series: shown.details.seriesName
          ? {
              name: shown.details.seriesName,
              position: shown.details.seriesPosition ?? null,
            }
          : null,
      }
    : { ...item.book, subtitle: null };
  const coverUrl = shown?.coverPreviewUrl ?? item.coverUrl;
  const details = [
    book.authors.length > 0 ? format.list(book.authors) : null,
    book.series
      ? book.series.position === null
        ? book.series.name
        : t("series", {
            name: book.series.name,
            position: format.number(book.series.position),
          })
      : null,
  ].filter((text) => text !== null);

  const fetchDetails = async () => {
    if (!isbn) return;
    setFetching(true);
    setFetchError(null);
    try {
      const found = await lookupIsbn(isbn);
      onFetched({
        details: fetchedDetails(item.book, found),
        coverPreviewUrl: found.coverPreviewUrl,
      });
    } catch (error) {
      setFetchError(
        error instanceof ApiError && error.code === "metadata_not_found"
          ? t("fetch.notFound")
          : t("fetch.unavailable"),
      );
    } finally {
      setFetching(false);
    }
  };

  return (
    <li className="flex flex-wrap items-center gap-x-4 gap-y-2 border-border border-t px-4 py-3 first:border-t-0">
      <div className="flex h-[60px] w-10 shrink-0 items-center justify-center overflow-hidden rounded bg-sidebar">
        {coverUrl ? (
          <img
            src={coverUrl}
            alt=""
            loading="lazy"
            className="h-full w-full object-cover"
          />
        ) : (
          <BookOpen aria-hidden size={18} className="text-ink-muted" />
        )}
      </div>
      <div className="min-w-0 flex-1 basis-48">
        <div className="flex items-center gap-2">
          <span className="truncate font-semibold text-sm">
            {book.subtitle ? `${book.title}: ${book.subtitle}` : book.title}
          </span>
          {(shown || item.fromCalibre) && (
            <span className="shrink-0 rounded-full bg-accent-tint px-2 font-medium text-accent-hover text-xs leading-[18px]">
              {shown ? t("catalogues") : t("calibre")}
            </span>
          )}
        </div>
        {details.length > 0 && (
          <p className="truncate text-[13px] text-ink-muted leading-[18px]">
            {details.join(" · ")}
          </p>
        )}
        <p className="truncate text-[13px] text-ink-muted leading-[18px]">
          {item.files
            .map((file) =>
              file.format
                ? `${file.format.toUpperCase()} · ${format.fileSize(file.size)}`
                : file.path,
            )
            .join(", ")}
        </p>
        {fetchError && option === "new" && (
          <p className="text-[13px] text-danger leading-[18px]">{fetchError}</p>
        )}
        {item.problem && (
          <p className="text-[13px] text-danger leading-[18px]">
            {problemText(item.problem)}
            {item.duplicateOf && (
              <>
                {" "}
                <Link to="/books/$bookId" params={{ bookId: item.duplicateOf }}>
                  {t("openBook")}
                </Link>
              </>
            )}
          </p>
        )}
      </div>
      {isbn && option === "new" && (
        <Button
          variant="ghost"
          className="size-10 shrink-0 p-0 text-accent hover:text-accent-hover"
          aria-label={t(shown ? "fetch.revert" : "fetch.action", {
            title: item.book.title,
            source: item.fromCalibre ? "Calibre" : t("fetch.files"),
          })}
          title={t(shown ? "fetch.revert" : "fetch.action", {
            title: item.book.title,
            source: item.fromCalibre ? "Calibre" : t("fetch.files"),
          })}
          disabled={fetching}
          onClick={() => {
            if (shown) {
              onFetched(null);
              setFetchError(null);
            } else void fetchDetails();
          }}
        >
          {fetching ? (
            <LoaderCircle aria-hidden size={18} className="animate-spin" />
          ) : shown ? (
            <Undo2 aria-hidden size={18} />
          ) : (
            <RefreshCw aria-hidden size={18} />
          )}
        </Button>
      )}
      <Select
        aria-label={t("actionLabel", { title: item.book.title })}
        className="w-full sm:w-64"
        value={option}
        disabled={!readable || item.duplicateOf !== null}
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

function Progress({
  run,
  error,
  onStop,
}: {
  run: Exclude<Run, { state: "choosing" }>;
  error: string | null;
  onStop: () => void;
}) {
  const { t } = useTranslation("imports");
  const problemText = useProblemText();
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
          className="h-full bg-accent transition-[width]"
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
                    {failure.title}: {problemText(failure.problem)}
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
