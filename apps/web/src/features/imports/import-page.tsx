import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { BookOpen } from "lucide-react";
import { useRef, useState } from "react";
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
import {
  type Choice,
  choicesOf,
  chosenOption,
  type Option,
  runImport,
} from "./choices";
import { type BatchItem, batchQuery, importItems } from "./queries";

type Problem = { code: string; message: string };
type Failure = { key: string; title: string; problem: Problem };

const knownProblems = [
  "duplicate_file",
  "format_exists",
  "unsupported_file",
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
  const items = useQuery(batchQuery);
  const [chosen, setChosen] = useState(new Map<string, Option>());
  const [run, setRun] = useState<Run>({ state: "choosing" });
  const [error, setError] = useState<Error | null>(null);
  const stop = useRef(false);

  const list = items.data ?? [];
  const choices = choicesOf(list, chosen);

  const checkAgain = () => {
    setChosen(new Map());
    setRun({ state: "choosing" });
    setError(null);
    void items.refetch();
  };

  const start = async (choices: Choice[]) => {
    stop.current = false;
    setError(null);
    const titles = new Map(list.map((item) => [item.key, item.book.title]));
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
                disabled={choices.length === 0}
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
        items.isError ? (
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
                disabled={choices.length === 0}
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
}: {
  item: BatchItem;
  option: Option;
  onChange: (option: Option) => void;
}) {
  const { t } = useTranslation("imports");
  const format = useFormat();
  const problemText = useProblemText();
  const { book } = item;
  const readable = item.files.every((file) => file.format !== null);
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

  return (
    <li className="flex flex-wrap items-center gap-x-4 gap-y-2 border-border border-t px-4 py-3 first:border-t-0">
      <div className="flex h-[60px] w-10 shrink-0 items-center justify-center overflow-hidden rounded bg-sidebar">
        {item.coverUrl ? (
          <img
            src={item.coverUrl}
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
          <span className="truncate font-semibold text-sm">{book.title}</span>
          {item.fromCalibre && (
            <span className="rounded-full bg-accent-tint px-2 font-medium text-accent-hover text-xs leading-[18px]">
              {t("calibre")}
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
      <Select
        aria-label={t("actionLabel", { title: book.title })}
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
