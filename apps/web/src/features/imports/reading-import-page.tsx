import { firstLine } from "@hootshelf/core";
import { useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import {
  CheckCircle2,
  LoaderCircle,
  Search,
  Star,
  TriangleAlert,
  Upload,
} from "lucide-react";
import {
  type ChangeEvent,
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
} from "react";
import { useTranslation } from "react-i18next";
import { QueryError } from "../../components/shell/error-states";
import { PageHeader } from "../../components/shell/page-header";
import { Button, buttonVariants } from "../../components/ui/button";
import { FormError } from "../../components/ui/field";
import { Select } from "../../components/ui/select";
import { ApiError } from "../../lib/api";
import { cn } from "../../lib/cn";
import { useDocumentTitle } from "../../lib/document-title";
import { useFormat } from "../../lib/format";
import { invalidate } from "../../lib/query-keys";
import { useErrorMessage } from "../../lib/use-error-message";
import {
  buildApplyDecisions,
  filterCounts,
  filterRows,
  mergeLookupBatch,
  type RowAction,
  type RowFilter,
  repeatedRows,
  resolvedAction,
  selectedImportCount,
  unreadableCount,
} from "./reading-choices";
import {
  applyReadingImport,
  discardReadingImport,
  getReadingImport,
  lookupReadingImportBatch,
  previewReadingCsv,
  type ReadingImportApplyResult,
  type ReadingImportPreview,
  type ReadingImportRow,
} from "./reading-queries";

const storageKey = "hootshelf.readingImportId";

function parseIsoDay(iso: string) {
  const [year, month, day] = iso.split("-").map(Number);
  return new Date(year ?? 2000, (month ?? 1) - 1, day ?? 1);
}

function MatchBadge({ row }: { row: ReadingImportRow }) {
  const { t } = useTranslation("imports");
  if (row.match?.alreadyImported) {
    return (
      <span className="inline-flex rounded-full bg-sidebar px-2.5 py-0.5 text-ink-muted text-xs">
        {t("readingHistory.badges.alreadyImported")}
      </span>
    );
  }
  if (row.match) {
    return (
      <span className="inline-flex rounded-full bg-accent-tint px-2.5 py-0.5 font-medium text-accent text-xs">
        {row.match.reason === "isbn"
          ? t("readingHistory.badges.matchedIsbn")
          : t("readingHistory.badges.matchedTitle")}
      </span>
    );
  }
  if (row.lookupState === "found" && row.candidate) {
    return (
      <span className="inline-flex rounded-full bg-accent-tint px-2.5 py-0.5 font-medium text-accent text-xs">
        {t("readingHistory.badges.lookedUp")}
      </span>
    );
  }
  if (row.lookupState === "not_found") {
    return (
      <span className="inline-flex rounded-full bg-sidebar px-2.5 py-0.5 text-ink-muted text-xs">
        {t("readingHistory.badges.notFound")}
      </span>
    );
  }
  return (
    <span className="inline-flex rounded-full bg-sidebar px-2.5 py-0.5 text-ink-muted text-xs">
      {t("readingHistory.badges.pending")}
    </span>
  );
}

export function ReadingImportPage() {
  const { t } = useTranslation("imports");
  useDocumentTitle(t("readingHistory.title"));
  const format = useFormat();
  const queryClient = useQueryClient();
  const errorMessage = useErrorMessage();
  const fileInputId = useId();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const stopLookupRef = useRef(false);

  const [preview, setPreview] = useState<ReadingImportPreview | null>(null);
  const [overrides, setOverrides] = useState<Map<number, RowAction>>(
    () => new Map(),
  );
  const [filter, setFilter] = useState<RowFilter>("all");
  const [parsing, setParsing] = useState(false);
  const [resuming, setResuming] = useState(false);
  const [lookingUp, setLookingUp] = useState(false);
  const [lookupError, setLookupError] = useState<string | null>(null);
  const [applying, setApplying] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [resumeError, setResumeError] = useState<Error | null>(null);
  const [done, setDone] = useState<ReadingImportApplyResult | null>(null);

  // Resume an in-progress preview after a page reload if one is stored.
  const resume = useCallback(async () => {
    const savedId = sessionStorage.getItem(storageKey);
    if (!savedId) return;
    setResumeError(null);
    setResuming(true);
    try {
      setPreview(await getReadingImport(savedId));
    } catch (err) {
      // Only an import the server no longer has is forgotten.
      if (err instanceof ApiError && err.status === 404) {
        sessionStorage.removeItem(storageKey);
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

  const handleFileChange = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    setResumeError(null);
    setError(null);
    setLookupError(null);
    setDone(null);
    setParsing(true);
    try {
      const csv = await file.text();
      const created = await previewReadingCsv(csv);
      setPreview(created);
      setOverrides(new Map());
      setFilter("all");
      sessionStorage.setItem(storageKey, created.id);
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

  const runCatalogueLookup = async () => {
    if (!preview) return;
    stopLookupRef.current = false;
    setLookingUp(true);
    setLookupError(null);
    let current = preview;
    try {
      while (current.pendingLookups > 0 && !stopLookupRef.current) {
        const batch = await lookupReadingImportBatch(current.id, 10);
        current = mergeLookupBatch(
          current,
          batch.updatedRows,
          batch.pendingLookups,
        );
        setPreview(current);
        if (batch.updatedRows.length === 0) break;
      }
    } catch (err) {
      if (err instanceof ApiError && err.code === "metadata_unavailable") {
        setLookupError(t("readingHistory.lookup.unavailable"));
      } else {
        setLookupError(errorMessage(err as Error));
      }
    } finally {
      setLookingUp(false);
    }
  };

  const handleApply = async () => {
    if (!preview) return;
    setApplying(true);
    setError(null);
    try {
      const decisions = buildApplyDecisions(preview.rows, overrides);
      const result = await applyReadingImport(preview.id, decisions);
      setDone(result);
      sessionStorage.removeItem(storageKey);
      await discardReadingImport(preview.id).catch(() => undefined);
      setPreview(null);
      await invalidate(queryClient, "bookAdded");
    } catch (err) {
      setError(errorMessage(err as Error));
    } finally {
      setApplying(false);
    }
  };

  const handleDiscard = async () => {
    stopLookupRef.current = true;
    if (preview) {
      await discardReadingImport(preview.id).catch(() => undefined);
    }
    sessionStorage.removeItem(storageKey);
    setPreview(null);
    setOverrides(new Map());
    setFilter("all");
    setError(null);
    setLookupError(null);
    setDone(null);
  };

  const setRowAction = (index: number, action: RowAction) => {
    setOverrides((prev) => {
      const next = new Map(prev);
      next.set(index, action);
      return next;
    });
  };

  const counts = preview ? filterCounts(preview.rows) : null;
  const repeats = preview
    ? repeatedRows(preview.rows)
    : new Map<number, number>();
  const visibleRows = preview ? filterRows(preview.rows, filter) : [];
  const notices = preview
    ? (
        [
          { key: "skipped", count: preview.skippedRows },
          { key: "repeated", count: repeats.size },
          { key: "unreadable", count: unreadableCount(preview.rows) },
        ] as const
      ).filter((notice) => notice.count > 0)
    : [];
  const chosenCount = preview
    ? selectedImportCount(preview.rows, overrides)
    : 0;
  const totalLookupTarget = preview
    ? preview.rows.filter((r) => r.lookupState !== "skipped").length
    : 0;
  const completedLookups = preview
    ? totalLookupTarget - preview.pendingLookups
    : 0;

  return (
    <>
      <PageHeader
        title={t("readingHistory.title")}
        subtitle={t("readingHistory.subtitle")}
      />

      {done && (
        <section className="flex flex-col gap-4 rounded-xl border border-border bg-surface p-6">
          <div className="flex items-start gap-3">
            <CheckCircle2
              aria-hidden
              size={22}
              className="mt-0.5 shrink-0 text-accent"
            />
            <p className="text-base">
              {t("readingHistory.doneSummary", {
                readings: format.number(done.createdReadings),
                books: format.number(done.createdBooks),
                skipped: format.number(done.skipped),
              })}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Link to="/reading" className={buttonVariants()}>
              {t("readingHistory.toReading")}
            </Link>
            <Link
              to="/statistics"
              className={buttonVariants({ variant: "secondary" })}
            >
              {t("readingHistory.toStatistics")}
            </Link>
            <Button variant="ghost" onClick={handleDiscard}>
              {t("readingHistory.discard")}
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

      {!done && !preview && (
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
            id={fileInputId}
            type="file"
            accept=".csv,text/csv"
            onChange={handleFileChange}
            disabled={parsing || resuming}
            className="sr-only"
          />

          <div className="flex items-center gap-3">
            <label
              htmlFor={fileInputId}
              className={cn(
                buttonVariants(),
                (parsing || resuming) && "pointer-events-none opacity-60",
              )}
            >
              {parsing || resuming ? (
                <LoaderCircle aria-hidden size={16} className="animate-spin" />
              ) : (
                <Upload aria-hidden size={16} />
              )}
              {parsing
                ? t("readingHistory.parsing")
                : t("readingHistory.chooseFile")}
            </label>
          </div>

          <FormError>{error ?? undefined}</FormError>
        </section>
      )}

      {!done && preview && counts && (
        <div className="flex flex-col gap-5">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-surface p-4">
            <div className="flex flex-col gap-0.5">
              <p className="font-semibold text-sm">
                {t(`readingHistory.source.${preview.source}`)}
              </p>
              <p className="text-ink-muted text-sm">
                {preview.rows.length === 0
                  ? t("readingHistory.emptyCsv")
                  : t("readingHistory.filters.all", {
                      count: preview.rows.length,
                    })}
              </p>
              {notices.map((notice) => (
                <p
                  key={notice.key}
                  className="flex items-center gap-1.5 text-lent text-sm"
                >
                  <TriangleAlert aria-hidden size={14} className="shrink-0" />
                  {t(`readingHistory.notices.${notice.key}`, {
                    count: notice.count,
                  })}
                </p>
              ))}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Button
                variant="secondary"
                onClick={handleDiscard}
                disabled={applying || lookingUp}
              >
                {t("readingHistory.discard")}
              </Button>
              <Button
                onClick={handleApply}
                disabled={applying || lookingUp || chosenCount === 0}
              >
                {applying && (
                  <LoaderCircle
                    aria-hidden
                    size={16}
                    className="animate-spin"
                  />
                )}
                {applying
                  ? t("readingHistory.importing")
                  : chosenCount === 0
                    ? t("readingHistory.nothingChosen")
                    : t("readingHistory.start", { count: chosenCount })}
              </Button>
            </div>
          </div>

          {preview.pendingLookups > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-surface p-4">
              <div className="flex flex-col gap-1">
                <p className="text-sm">
                  {lookingUp
                    ? t("readingHistory.lookup.running", {
                        done: format.number(completedLookups),
                        total: format.number(totalLookupTarget),
                      })
                    : t("readingHistory.lookup.pending", {
                        count: preview.pendingLookups,
                      })}
                </p>
                {lookupError && (
                  <p className="text-danger text-sm" role="alert">
                    {lookupError}
                  </p>
                )}
              </div>
              {lookingUp ? (
                <Button
                  variant="secondary"
                  onClick={() => {
                    stopLookupRef.current = true;
                  }}
                >
                  {t("readingHistory.lookup.stop")}
                </Button>
              ) : (
                <Button
                  variant="secondary"
                  onClick={runCatalogueLookup}
                  disabled={applying}
                >
                  <Search aria-hidden size={16} />
                  {completedLookups > 0
                    ? t("readingHistory.lookup.resume")
                    : t("readingHistory.lookup.start")}
                </Button>
              )}
            </div>
          )}

          <FormError>{error ?? undefined}</FormError>

          {preview.rows.length > 0 && (
            <>
              <div
                role="tablist"
                aria-label={t("readingHistory.columns.match")}
                className="flex flex-wrap gap-2"
              >
                {(
                  [
                    ["all", counts.all],
                    ["matched", counts.matched],
                    ["looked_up", counts.lookedUp],
                    ["not_found", counts.notFound],
                    ["already_imported", counts.alreadyImported],
                  ] as const
                ).map(([key, count]) => {
                  const labelKey =
                    key === "looked_up"
                      ? "lookedUp"
                      : key === "not_found"
                        ? "notFound"
                        : key === "already_imported"
                          ? "alreadyImported"
                          : key;
                  const active = filter === key;
                  return (
                    <button
                      key={key}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => setFilter(key)}
                      className={cn(
                        "rounded-full border px-3 py-1.5 text-sm transition-colors",
                        active
                          ? "border-accent bg-accent text-on-accent"
                          : "border-border bg-surface text-ink hover:bg-sidebar",
                      )}
                    >
                      {t(`readingHistory.filters.${labelKey}`, { count })}
                    </button>
                  );
                })}
              </div>

              <div className="overflow-x-auto rounded-xl border border-border bg-surface">
                <table className="w-full border-collapse text-left text-sm">
                  <thead>
                    <tr className="border-border border-b bg-sidebar/50 text-ink-muted text-xs">
                      <th className="px-4 py-3 font-medium">
                        {t("readingHistory.columns.book")}
                      </th>
                      <th className="px-4 py-3 font-medium">
                        {t("readingHistory.columns.match")}
                      </th>
                      <th className="px-4 py-3 font-medium">
                        {t("readingHistory.columns.action")}
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {visibleRows.map((row) => {
                      const action = resolvedAction(row, overrides);
                      const displayTitle = row.candidate?.title || row.title;
                      const displayAuthors =
                        row.candidate && row.candidate.authors.length > 0
                          ? row.candidate.authors
                          : row.authors;
                      const reviewPreview = row.note ? firstLine(row.note) : "";
                      const dates =
                        row.startedOn && row.endedOn
                          ? `${format.date(parseIsoDay(row.startedOn))} – ${format.date(parseIsoDay(row.endedOn))}`
                          : (row.endedOn ?? row.startedOn)
                            ? format.date(
                                parseIsoDay(
                                  (row.endedOn ?? row.startedOn) as string,
                                ),
                              )
                            : "";
                      const repeatedLine = repeats.get(row.index);
                      const hints = [
                        ...(repeatedLine === undefined
                          ? []
                          : [
                              t("readingHistory.hints.repeated", {
                                line: repeatedLine,
                              }),
                            ]),
                        ...row.unreadable.map((field) =>
                          t(`readingHistory.hints.${field}`),
                        ),
                      ];
                      return (
                        <tr
                          key={row.index}
                          className={cn(action === "skip" && "opacity-60")}
                        >
                          <td className="min-w-0 px-4 py-3 align-top">
                            <p className="font-medium text-ink">
                              {displayTitle}
                            </p>
                            {displayAuthors.length > 0 && (
                              <p className="text-ink-muted text-xs">
                                {format.list(displayAuthors)}
                              </p>
                            )}
                            <p className="mt-1 flex flex-wrap items-center gap-x-2 text-ink-muted text-xs">
                              <span>
                                {t(`readingHistory.statuses.${row.status}`)}
                              </span>
                              {dates && <span>{dates}</span>}
                              {row.rating ? (
                                <span className="inline-flex items-center gap-1">
                                  <Star
                                    aria-hidden
                                    size={12}
                                    className="fill-current text-accent"
                                  />
                                  {row.rating}
                                </span>
                              ) : null}
                            </p>
                            {hints.map((hint) => (
                              <p
                                key={hint}
                                className="mt-1 flex items-center gap-1.5 text-lent text-xs"
                              >
                                <TriangleAlert
                                  aria-hidden
                                  size={12}
                                  className="shrink-0"
                                />
                                {hint}
                              </p>
                            ))}
                            {reviewPreview && (
                              <p className="mt-1 line-clamp-1 text-ink-muted text-xs italic">
                                “{reviewPreview}”
                              </p>
                            )}
                          </td>
                          <td className="px-4 py-3 align-top">
                            <MatchBadge row={row} />
                          </td>
                          <td className="px-4 py-3 align-top">
                            <Select
                              aria-label={t("readingHistory.actionLabel", {
                                title: displayTitle,
                              })}
                              value={action}
                              disabled={applying || lookingUp}
                              onChange={(event) =>
                                setRowAction(
                                  row.index,
                                  event.target.value as RowAction,
                                )
                              }
                              className="h-9 w-full min-w-40 max-w-[220px] text-xs"
                            >
                              {row.match && (
                                <option value="match">
                                  {t("readingHistory.actions.match", {
                                    title: row.match.title,
                                  })}
                                </option>
                              )}
                              <option value="create">
                                {t("readingHistory.actions.create")}
                              </option>
                              <option value="skip">
                                {t("readingHistory.actions.skip")}
                              </option>
                            </Select>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>
      )}
    </>
  );
}
