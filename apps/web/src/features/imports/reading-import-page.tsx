import { actionTimes } from "@hootshelf/core";
import { useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { Upload } from "lucide-react";
import {
  type ChangeEvent,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import { flushSync } from "react-dom";
import { useTranslation } from "react-i18next";
import { QueryError } from "../../components/shell/error-states";
import { Button, buttonVariants } from "../../components/ui/button";
import { FormError } from "../../components/ui/field";
import { useToast } from "../../components/ui/toast";
import { ApiError } from "../../lib/api";
import { useFormat } from "../../lib/format";
import { invalidate } from "../../lib/query-keys";
import { useErrorMessage } from "../../lib/use-error-message";
import { PartHeader } from "../settings/part-header";
import { useSettingsTitle } from "../settings/settings-title";
import { DecisionRow } from "./decision-row";
import type { Group } from "./groups";
import { ImportGroups } from "./import-groups";
import { takeLostFocus } from "./import-progress";
import {
  addAllWithoutDetails,
  buildApplyDecisions,
  mergeLookupBatch,
  openClusters,
  openRepeats,
  type RowAction,
  readingGroupOf,
  readingImportCount,
} from "./reading-choices";
import {
  decideRows,
  forgetReadingImport,
  markUnanswered,
  putBackRow,
  readingImportKey,
  storedDraft,
  useReadingDraft,
} from "./reading-draft";
import {
  applyReadingImport,
  discardReadingImport,
  getReadingImport,
  lookupReadingImportBatch,
  previewReadingCsv,
  type ReadingImportPreview,
  type ReadingImportRow,
} from "./reading-queries";
import {
  NotedRow,
  Paged,
  ReadLine,
  ReadyReadRow,
  titleOf,
} from "./reading-rows";
import { runOf, useImportRun } from "./run-store";

/** The lookup under way, which the next one waits for. */
let lookupUnderWay: Promise<void> = Promise.resolve();

export function ReadingImportPage() {
  const { t } = useTranslation(["imports", "settings"]);
  const { t: tCommon } = useTranslation();
  useSettingsTitle(t("settings:pages.files.title"));
  const format = useFormat();
  const queryClient = useQueryClient();
  const errorMessage = useErrorMessage();
  const toast = useToast();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const { run, start, clear } = useImportRun("reading");

  const [preview, setPreview] = useState<ReadingImportPreview | null>(null);
  const [parsing, setParsing] = useState(false);
  const [resuming, setResuming] = useState(false);
  const [lookupError, setLookupError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [wasBroughtIn, setWasBroughtIn] = useState(false);
  const statusRef = useRef<HTMLParagraphElement>(null);
  const [resumeError, setResumeError] = useState<Error | null>(null);
  const draft = useReadingDraft(preview?.id);

  const isRunning = run.state === "running";
  const isEnded = run.state === "done";
  const previewId = preview?.id;

  // Resume an in-progress preview after a page reload if one is stored.
  const resume = useCallback(async () => {
    const savedId = sessionStorage.getItem(readingImportKey);
    if (!savedId) return;
    setResumeError(null);
    setResuming(true);
    try {
      setPreview(await getReadingImport(savedId));
    } catch (err) {
      // Only an import the server no longer has is forgotten.
      if (err instanceof ApiError && err.status === 404) {
        forgetReadingImport();
        setPreview(null);
      } else {
        setResumeError(err as Error);
      }
    } finally {
      setResuming(false);
    }
  }, []);

  useEffect(() => {
    void resume();
  }, [resume]);

  // After an import the server holds what is left of the preview.
  useEffect(() => {
    if (isEnded) void resume();
  }, [isEnded, resume]);

  // The catalogues are asked by themselves, as long as the preview is shown.
  const pendingLookups = preview?.pendingLookups ?? 0;
  const wantsLookups =
    pendingLookups > 0 && !isRunning && !isEnded && lookupError === null;
  useEffect(() => {
    if (!previewId || !wantsLookups) return;
    let isStopped = false;
    const earlier = lookupUnderWay;
    lookupUnderWay = (async () => {
      await earlier;
      try {
        while (!isStopped) {
          const batch = await lookupReadingImportBatch(previewId, 10);
          setPreview((current) =>
            current?.id === previewId
              ? mergeLookupBatch(
                  current,
                  batch.updatedRows,
                  batch.pendingLookups,
                )
              : current,
          );
          if (batch.updatedRows.length === 0 || batch.pendingLookups === 0) {
            break;
          }
        }
      } catch (err) {
        if (!isStopped) {
          setLookupError(
            err instanceof ApiError && err.code === "metadata_unavailable"
              ? t("readingHistory.lookup.unavailable")
              : errorMessage(err as Error),
          );
        }
      }
    })();
    return () => {
      isStopped = true;
    };
  }, [previewId, wantsLookups, t, errorMessage]);

  const handleFileChange = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    setResumeError(null);
    setError(null);
    setLookupError(null);
    setWasBroughtIn(false);
    setParsing(true);
    try {
      const csv = await file.text();
      const created = await previewReadingCsv(csv);
      forgetReadingImport();
      sessionStorage.setItem(readingImportKey, created.id);
      setPreview(created);
    } catch (err) {
      if (err instanceof ApiError && err.code === "unsupported_import_format") {
        setError(t("readingHistory.unsupportedFormat"));
      } else {
        setError(errorMessage(err as Error));
      }
    } finally {
      setParsing(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  const reset = () => {
    clear();
    forgetReadingImport();
    setPreview(null);
    setError(null);
    setLookupError(null);
    setWasBroughtIn(false);
  };

  const handleDiscard = async () => {
    if (preview) {
      await discardReadingImport(preview.id).catch(() => undefined);
    }
    reset();
  };

  const rows = preview?.rows ?? [];
  const { overrides } = draft;
  const clusters = openClusters(rows, overrides);
  const twice = openRepeats(rows, overrides);
  const groups: Record<Group, ReadingImportRow[]> = {
    ready: [],
    decision: [],
    here: [],
    problem: rows.filter((row) => row.unreadable.length > 0),
  };
  for (const row of rows) {
    groups[readingGroupOf(row, overrides, twice)].push(row);
  }
  const unknown = groups.decision.filter((row) => !twice.has(row.index));
  const questions: (ReadingImportRow | ReadingImportRow[])[] = [
    ...clusters,
    ...unknown,
  ];
  const reads = readingImportCount(rows, overrides);
  const skippedRows = preview?.skippedRows ?? 0;

  /** Where the focus goes when what had it is gone. */
  const takeFocus = (at: number) => {
    const focused = document.activeElement;
    // Safari leaves it with the page's main part when a button is clicked.
    const isLost = focused === document.body || focused?.id === "main";
    if (at < 0 && !isLost) return;
    const open = document.querySelectorAll("[data-decision]");
    const next =
      (at < 0
        ? null
        : open[Math.min(at, open.length - 1)]?.querySelector("button")) ??
      document.querySelector<HTMLElement>("[data-import]") ??
      document.querySelector<HTMLElement>("[data-group]") ??
      document.getElementById("main");
    next?.focus({ preventScroll: true });
  };

  /** Takes an answer, and offers to take it back. */
  const decide = (
    changes: [number, RowAction | undefined][],
    message?: string,
    question?: string,
  ) => {
    if (!preview || runOf("reading").state === "running") return;
    const { id } = preview;
    const before = changes.map(
      ([index]) => [index, overrides.get(index)] as const,
    );
    // Not by the focus: Safari gives a clicked button none.
    const at = [
      ...document.querySelectorAll<HTMLElement>("[data-decision]"),
    ].findIndex((row) => row.dataset.decision === question);
    flushSync(() => decideRows(id, changes));
    takeFocus(at);
    if (!message) return;
    toast({
      message,
      undo: {
        ms: actionTimes.undo,
        onClick: () => {
          if (runOf("reading").state !== "running") decideRows(id, before);
        },
      },
    });
  };

  /** A row of the ready list keeps the focus, wherever its answer puts it. */
  const answerReady = (index: number, action: RowAction | "back") => {
    if (!preview || runOf("reading").state === "running") return;
    const { id } = preview;
    flushSync(() => {
      if (action === "back") putBackRow(id, index);
      else decideRows(id, [[index, action]]);
    });
    const button =
      action === "new" || action === "match"
        ? `[data-row="${index}"] [data-answer="new"]`
        : `[data-row="${index}"] [data-answer="out"]`;
    const target =
      document.querySelector<HTMLElement>(button) ??
      document.querySelector<HTMLElement>(
        `[data-decision="row-${index}"] button`,
      );
    if (target) target.focus({ preventScroll: true });
    else takeFocus(-1);
  };

  const added = (count: number) =>
    t("readingHistory.moreReady", {
      count,
      formatted: format.number(count),
    });

  const startImport = () => {
    if (!preview || runOf("reading").state === "running") return;
    const { id } = preview;
    const decisions = buildApplyDecisions(rows, overrides);
    const state = {
      count: reads,
      done: 0,
      added: 0,
      failures: [],
      arrived: [],
      undecided: questions.length,
      taken: new Set<string>(),
    };
    const keep = questions.flat().map((row) => row.index);
    const sent = rows.map((row) => row.index);
    setError(null);
    setWasBroughtIn(false);
    start(async (report) => {
      report({ state: "running", ...state });
      try {
        const result = await applyReadingImport(id, decisions, keep);
        if (keep.length === 0) {
          forgetReadingImport();
        } else {
          setPreview(
            (current) =>
              current && {
                ...current,
                rows: current.rows.filter((row) => keep.includes(row.index)),
              },
          );
        }
        report({
          state: "done",
          ...state,
          done: result.createdReadings,
          added: result.createdBooks,
        });
        await invalidate(queryClient, "bookAdded");
      } catch (err) {
        const isLost = !(err instanceof ApiError) || err.status >= 500;
        // What the server has now tells whether an import took rows with it.
        const left = await getReadingImport(id).catch((error) =>
          error instanceof ApiError && error.status === 404 ? null : undefined,
        );
        const isGone = left === null && (isLost || storedDraft(id).unanswered);
        const isTaken =
          left && sent.some((i) => !left.rows.some((row) => row.index === i));
        if (!isGone && !isTaken) {
          if (isLost) markUnanswered(id);
          report({ state: "stopped", ...state, error: err as Error });
          return;
        }
        if (isGone) forgetReadingImport();
        setPreview(left ?? null);
        setWasBroughtIn(true);
        report({ state: "choosing" });
        await invalidate(queryClient, "bookAdded");
      }
    });
  };

  const readsText = (
    key: "readingHistory.start" | "readingHistory.imported",
    count: number,
  ) => t(key, { count, formatted: format.number(count) });

  const answerRepeat = (cluster: ReadingImportRow[], taken?: number) =>
    decide(
      cluster.map((row) => [
        row.index,
        taken !== undefined && row.index !== taken
          ? "skip"
          : row.match
            ? "match"
            : "create",
      ]),
      added(taken === undefined ? cluster.length : 1),
      `row-${cluster[0]?.index}`,
    );

  const renderQuestion = (question: ReadingImportRow | ReadingImportRow[]) => {
    if (!Array.isArray(question)) {
      const id = `row-${question.index}`;
      const title = titleOf(question);
      return (
        <DecisionRow
          key={id}
          id={id}
          title={title}
          question={
            <>
              {t("readingHistory.unknownBook", { title })}
              <ReadLine row={question} />
            </>
          }
          answers={[
            {
              key: "create",
              label: t("readingHistory.addWithout"),
              onClick: () => decide([[question.index, "create"]], added(1), id),
            },
            {
              key: "skip",
              label: t("leaveOut"),
              onClick: () =>
                decide([[question.index, "skip"]], t("leftOut"), id),
            },
          ]}
        />
      );
    }
    const first = question[0] as ReadingImportRow;
    const id = `row-${first.index}`;
    const title = titleOf(first);
    // Two reads of one day are one read: then there is only one to choose.
    const differ =
      new Set(question.map((row) => `${row.status}|${row.endedOn}`)).size > 1;
    return (
      <DecisionRow
        key={id}
        id={id}
        title={title}
        question={t("readingHistory.twice", {
          title,
          times: question.length,
        })}
        answers={[
          ...question.map((row) => ({
            key: String(row.index),
            label: t("readingHistory.line", { line: row.line }),
            sub: <ReadLine row={row} />,
            onClick: () => answerRepeat(question, row.index),
          })),
          ...(differ
            ? [
                {
                  key: "all",
                  label:
                    question.length === 2
                      ? t("readingHistory.both")
                      : t("readingHistory.all", { times: question.length }),
                  onClick: () => answerRepeat(question),
                },
              ]
            : []),
          {
            key: "skip",
            label: t("leaveOut"),
            onClick: () =>
              decide(
                question.map((row) => [row.index, "skip"]),
                t("leftOut"),
                id,
              ),
          },
        ]}
      />
    );
  };

  const isAsked = preview?.rows.filter((r) => r.lookupState !== "skipped");
  const broughtInNote = wasBroughtIn && (
    <div className="flex w-full flex-wrap items-center gap-x-3 gap-y-2 text-sm">
      <p ref={takeLostFocus} tabIndex={-1}>
        {t("readingHistory.broughtIn")}
      </p>
      <Link
        to="/journal"
        className={buttonVariants({ variant: "secondary", size: "small" })}
      >
        {t("readingHistory.toJournal")}
      </Link>
    </div>
  );

  return (
    <>
      <PartHeader
        title={t("readingHistory.title")}
        subtitle={t("readingHistory.subtitle")}
      />

      {run.state === "done" && (
        <section className="flex flex-col gap-3 rounded-xl border border-border bg-surface p-5">
          <h3
            ref={takeLostFocus}
            tabIndex={-1}
            className="font-serif text-section"
          >
            {readsText("readingHistory.imported", run.done)}
          </h3>
          {run.added > 0 && (
            <p>
              {t("arrived", {
                count: run.added,
                formatted: format.number(run.added),
              })}
            </p>
          )}
          {run.count > run.done && (
            <p>
              {t("readingHistory.already", {
                count: run.count - run.done,
                formatted: format.number(run.count - run.done),
              })}
            </p>
          )}
          {run.undecided > 0 && (
            <p>
              {t("groups.decision", {
                count: run.undecided,
                formatted: format.number(run.undecided),
              })}
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            <Link to="/journal" className={buttonVariants()}>
              {t("readingHistory.toJournal")}
            </Link>
            <Button
              variant="secondary"
              onClick={run.undecided > 0 ? clear : reset}
            >
              {run.undecided > 0
                ? t("backToRest")
                : t("readingHistory.another")}
            </Button>
          </div>
        </section>
      )}

      {resumeError && !preview && (
        <QueryError
          error={resumeError}
          onRetry={() => void resume()}
          className="mb-5"
        />
      )}

      {!isEnded && !preview && (
        <section className="flex flex-col gap-4 rounded-xl border border-border bg-surface p-6">
          <div className="flex flex-col gap-1">
            <h2 className="font-semibold font-serif text-[22px] leading-7">
              {t("readingHistory.uploadTitle")}
            </h2>
            <p className="text-ink-muted text-sm">
              {t("readingHistory.uploadHint")}
            </p>
          </div>

          <input
            ref={fileInputRef}
            type="file"
            accept=".csv,text/csv"
            aria-label={t("readingHistory.chooseFile")}
            hidden
            onChange={handleFileChange}
          />

          <Button
            pending={parsing || resuming}
            onClick={() => fileInputRef.current?.click()}
            className="self-start"
          >
            <Upload aria-hidden size={16} />
            {t("readingHistory.chooseFile")}
          </Button>
          {parsing && (
            <p role="status" className="text-ink-muted text-sm">
              {t("readingHistory.parsing")}
            </p>
          )}

          <FormError>{error ?? undefined}</FormError>
          {broughtInNote}
        </section>
      )}

      {!isEnded && preview && (
        <div className="flex flex-col gap-5">
          <div className="flex flex-col gap-0.5">
            <p className="font-semibold text-sm">
              {t(`readingHistory.source.${preview.source}`)}
            </p>
            {preview.rows.length === 0 && (
              <p className="text-ink-muted text-sm">
                {t("readingHistory.emptyCsv")}
              </p>
            )}
            {wantsLookups && (
              <p
                ref={statusRef}
                tabIndex={-1}
                className="text-ink-muted text-sm"
              >
                {t("readingHistory.lookup.running", {
                  done: format.number((isAsked?.length ?? 0) - pendingLookups),
                  total: format.number(isAsked?.length ?? 0),
                })}
              </p>
            )}
          </div>
          {lookupError && (
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <p role="alert">{lookupError}</p>
              <Button
                variant="secondary"
                size="small"
                onClick={() => {
                  flushSync(() => setLookupError(null));
                  // The button goes: on to what says that it is asked again.
                  statusRef.current?.focus();
                }}
              >
                {tCommon("errors.retry")}
              </Button>
            </div>
          )}
          <ImportGroups
            ready={{
              count: groups.ready.length,
              // One left out stays listed, so that it can be put back.
              title: t("groups.ready", {
                count: reads,
                formatted: format.number(reads),
              }),
              strip: null,
              rows: (
                <Paged items={groups.ready}>
                  {(row) => (
                    <ReadyReadRow
                      key={row.index}
                      row={row}
                      answer={overrides.get(row.index)}
                      isAsking={wantsLookups}
                      onAction={(action) => answerReady(row.index, action)}
                    />
                  )}
                </Paged>
              ),
            }}
            decisions={{
              count: questions.length,
              title: t("groups.decision", {
                count: questions.length,
                formatted: format.number(questions.length),
              }),
              rows: (
                <>
                  {unknown.length > 1 && (
                    <li className="px-4 py-3">
                      <Button
                        variant="secondary"
                        onClick={() => {
                          const all = addAllWithoutDetails(rows, overrides);
                          decide(
                            unknown.map((row) => [
                              row.index,
                              all.get(row.index),
                            ]),
                            added(unknown.length),
                          );
                        }}
                      >
                        {t("readingHistory.addAll", {
                          formatted: format.number(unknown.length),
                        })}
                      </Button>
                    </li>
                  )}
                  <Paged items={questions}>{renderQuestion}</Paged>
                </>
              ),
            }}
            problems={{
              count: groups.problem.length + skippedRows,
              title: t("readingHistory.problems", {
                count: groups.problem.length + skippedRows,
                formatted: format.number(groups.problem.length + skippedRows),
              }),
              rows: (
                <>
                  {skippedRows > 0 && (
                    <li className="px-4 py-3 text-sm">
                      {t("readingHistory.notices.skipped", {
                        count: skippedRows,
                      })}{" "}
                      {preview.skippedLines.length > 0 &&
                        t("readingHistory.skippedLines", {
                          lines: format.list(preview.skippedLines.map(String)),
                        })}
                    </li>
                  )}
                  {groups.problem.length > 0 && (
                    <li className="border-border border-t px-4 py-3 text-sm first:border-t-0">
                      {t("readingHistory.withoutCell", {
                        count: groups.problem.length,
                      })}
                    </li>
                  )}
                  <Paged items={groups.problem}>
                    {(row) => (
                      <NotedRow key={row.index} row={row}>
                        <p className="text-[13px] leading-[18px]">
                          {[
                            t("readingHistory.line", { line: row.line }),
                            ...row.unreadable.map((field) =>
                              t(`readingHistory.hints.${field}`),
                            ),
                          ].join(" · ")}
                        </p>
                      </NotedRow>
                    )}
                  </Paged>
                </>
              ),
              again: null,
            }}
            here={{
              count: groups.here.length,
              title: t("readingHistory.here", {
                count: groups.here.length,
                formatted: format.number(groups.here.length),
              }),
              rows: (
                <Paged items={groups.here}>
                  {(row) => (
                    <NotedRow key={row.index} row={row}>
                      <ReadLine row={row} />
                    </NotedRow>
                  )}
                </Paged>
              ),
            }}
            button={
              <div className="flex flex-wrap items-center gap-2">
                {reads > 0 && (
                  <Button
                    data-import
                    size="big"
                    pending={isRunning}
                    onClick={startImport}
                  >
                    {readsText("readingHistory.start", reads)}
                  </Button>
                )}
                <Button
                  variant="secondary"
                  blocked={isRunning}
                  onClick={handleDiscard}
                >
                  {t("readingHistory.discard")}
                </Button>
                {run.state === "stopped" && run.error && (
                  <div className="w-full">
                    <FormError>{errorMessage(run.error)}</FormError>
                  </div>
                )}
                {broughtInNote}
              </div>
            }
          />
        </div>
      )}
    </>
  );
}
