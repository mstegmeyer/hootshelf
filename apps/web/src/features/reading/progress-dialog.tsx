import {
  clock,
  fromIsoDate,
  outrankedBy,
  percent,
  todayIso,
} from "@hootshelf/core";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronDown, Trash2 } from "lucide-react";
import { type FormEvent, type ReactNode, useId, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "../../components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogTrigger,
} from "../../components/ui/dialog";
import { Field, FormError } from "../../components/ui/field";
import { Segmented } from "../../components/ui/segmented";
import { TimeField } from "../../components/ui/time-field";
import { api, unwrap } from "../../lib/api";
import { useFormat } from "../../lib/format";
import { useErrorMessage } from "../../lib/use-error-message";
import { ProgressBar } from "./progress-bar";
import { myReadingQuery, refreshReading } from "./queries";
import { type ReachedTranslate, reachedText } from "./reached-text";
import { useConfirmFinished } from "./use-finish";

/**
 * Logs progress on a book, or finishes it: with "I finished the book" or by
 * entering its last page. Offered only while the book is being read, so a
 * finish from here can always go back to reading. Holds the read-through's
 * entries, folded away, so that a wrong one can be removed and logged again.
 */
export function ProgressDialog({
  book,
  page,
  time,
  timeOnly,
  trigger,
}: {
  book: {
    id: string;
    title: string;
    pageCount: number | null;
    duration: number | null;
  };
  /** The page reached so far. */
  page: number | null;
  /** The time reached so far, in milliseconds. */
  time: number | null;
  /** The book is only an audiobook: it has no pages to choose. */
  timeOnly: boolean;
  trigger: ReactNode;
}) {
  const { t } = useTranslation(["reading", "common"]);
  const errorMessage = useErrorMessage();
  const format = useFormat();
  const queryClient = useQueryClient();
  const confirmFinished = useConfirmFinished();
  const pageId = useId();
  const [open, setOpen] = useState(false);
  const [unit, setUnit] = useState<"page" | "time">("page");
  // The main field takes the cursor when the dialog opens, not when the
  // unit changes, so the cursor stays on the unit's choice.
  const [unitChanged, setUnitChanged] = useState(false);
  const [newPage, setNewPage] = useState("");
  const [newTime, setNewTime] = useState<number | null>(null);
  const [totalPages, setTotalPages] = useState("");
  const [date, setDate] = useState(todayIso);
  const [entriesOpen, setEntriesOpen] = useState(false);
  const [noted, setNoted] = useState(false);

  const reading = useQuery({ ...myReadingQuery(book.id), enabled: open });
  const entries = reading.data?.current?.entries ?? [];
  const remove = useMutation({
    mutationFn: (id: string) =>
      unwrap(
        api.reading.books[":bookId"].progress[":id"].$delete({
          param: { bookId: book.id, id },
        }),
      ),
    // Also after a 404: the entry is gone either way.
    onSettled: () => refreshReading(queryClient),
  });
  const place: ReachedTranslate = (key, values) => t(key, values);
  const placeOf = (entry: { page: number | null; time: number | null }) =>
    reachedText(
      {
        ...entry,
        pageCount: book.pageCount,
        duration: book.duration,
      },
      place,
    );

  const pageCount = book.pageCount ?? (Number(totalPages) || undefined);
  const save = useMutation({
    mutationFn: (mode: "save" | "finish") => {
      const finished = mode === "finish";
      const param = { bookId: book.id };
      const added = book.pageCount ? undefined : pageCount;
      return unwrap(
        finished
          ? api.reading.books[":bookId"].finish.$post({
              param,
              json: { date, pageCount: added },
            })
          : api.reading.books[":bookId"].progress.$post({
              param,
              json:
                inTime && newTime !== null
                  ? { date, time: newTime }
                  : { date, page: Number(newPage), pageCount: added },
            }),
      );
    },
    onSuccess: async (state) => {
      await refreshReading(queryClient);
      setOpen(false);
      // "I finished the book", or the last page, which finishes it too.
      if (state.current?.status === "read") {
        void confirmFinished({
          book,
          before: { status: "reading" },
          state,
        });
      }
    },
  });

  const openChange = (next: boolean) => {
    setOpen(next);
    if (!next) return;
    setUnit(time === null ? "page" : "time");
    setUnitChanged(false);
    setNewPage(page === null ? "" : String(page));
    setNewTime(time);
    setTotalPages("");
    setDate(todayIso());
    setEntriesOpen(false);
    setNoted(false);
    save.reset();
    remove.reset();
  };

  const reached = Number(newPage);
  const { duration } = book;
  const inTime = duration !== null && (timeOnly || unit === "time");
  const beyondLastPage =
    !inTime && !!book.pageCount && newPage !== "" && reached > book.pageCount;
  const errorId = `${pageId}-error`;

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (beyondLastPage) return;
    save.mutate("save");
  };

  const since = reached - (page ?? 0);
  const beyondEnd = inTime && newTime !== null && newTime > duration;
  const unfilled = inTime && newTime === null;
  const timeReached = newTime ?? 0;
  // A lower page than one already logged that day saves, but does not count.
  const outranked =
    !beyondEnd &&
    !beyondLastPage &&
    date &&
    (inTime ? newTime !== null : newPage !== "")
      ? outrankedBy(
          entries,
          {
            date,
            page: inTime ? null : reached,
            time: inTime ? newTime : null,
          },
          { pageCount: pageCount ?? null, duration },
        )
      : undefined;
  // The note points at the list, so it opens it. It stays open when the note
  // goes, as that happens by removing an entry from it.
  if (noted !== !!outranked) {
    setNoted(!!outranked);
    if (outranked) setEntriesOpen(true);
  }

  return (
    <Dialog open={open} onOpenChange={openChange}>
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent title={t("progress.title")} layout="sheet">
        <p className="-mt-4 text-ink-muted text-sm leading-5">{book.title}</p>
        <form noValidate onSubmit={submit} className="flex flex-col gap-[18px]">
          {duration !== null && !timeOnly && (
            <Segmented
              kind="choice"
              name={`${pageId}-unit`}
              label={t("progress.unit")}
              className="grid grid-cols-2 md:rounded-[9px]"
              itemClassName="flex h-11 items-center justify-center text-[13px] leading-4 md:h-8 md:rounded-md"
              items={[
                { value: "page", label: t("progress.unitPage") },
                { value: "time", label: t("progress.unitTime") },
              ]}
              value={unit}
              onChange={(choice) => {
                setUnit(choice);
                setUnitChanged(true);
              }}
            />
          )}
          {inTime ? (
            <div className="flex flex-col gap-2">
              <div className="flex flex-wrap items-baseline gap-x-3 gap-y-2">
                <TimeField
                  label={t("progress.time")}
                  value={newTime}
                  onChange={setNewTime}
                  withSeconds
                  size="large"
                  autoFocus={!unitChanged}
                />
                <span className="text-ink-muted text-lg leading-6">
                  {t("progress.of", { total: clock(duration) })}
                </span>
              </div>
            </div>
          ) : (
            <div className="flex flex-col gap-2">
              <label
                htmlFor={pageId}
                className="font-semibold text-[13px] leading-[18px]"
              >
                {t("progress.page")}
              </label>
              <div className="flex items-baseline gap-3">
                <input
                  id={pageId}
                  type="number"
                  inputMode="numeric"
                  required
                  min={0}
                  aria-invalid={beyondLastPage || undefined}
                  aria-describedby={beyondLastPage ? errorId : undefined}
                  autoFocus={!unitChanged}
                  value={newPage}
                  onChange={(event) => setNewPage(event.target.value)}
                  // Typing 450 replaces 412 instead of adding to it.
                  onFocus={(event) => event.currentTarget.select()}
                  className="h-16 w-[132px] rounded-xl border border-control bg-surface px-3.5 font-semibold font-serif text-4xl text-ink tabular-nums"
                />
                {book.pageCount && (
                  <span className="text-ink-muted text-lg leading-6">
                    {t("progress.of", { total: book.pageCount })}
                  </span>
                )}
              </div>
              {beyondLastPage && (
                <p id={errorId} role="alert" className="text-danger text-sm">
                  {t("progress.beyondLastPage", { count: book.pageCount })}
                </p>
              )}
            </div>
          )}
          {!inTime && !book.pageCount && (
            <Field
              label={t("progress.totalPages")}
              hint={t("progress.totalPagesHint")}
              type="number"
              inputMode="numeric"
              min={Math.max(1, reached)}
              value={totalPages}
              onChange={(event) => setTotalPages(event.target.value)}
            />
          )}
          {inTime && newTime !== null && !beyondEnd && (
            <div className="flex flex-col gap-2">
              <ProgressBar value={percent(timeReached, duration)} />
              <span className="text-ink-muted text-sm leading-5">
                {t("progress.percent", {
                  percent: percent(timeReached, duration),
                })}
                {time !== null &&
                  newTime > time &&
                  ` · ${t("progress.sinceTime", { amount: format.length(newTime - time) })}`}
              </span>
            </div>
          )}
          {!inTime && pageCount && newPage !== "" && !beyondLastPage && (
            <div className="flex flex-col gap-2">
              <ProgressBar value={percent(reached, pageCount)} />
              <span className="text-ink-muted text-sm leading-5">
                {t("progress.percent", {
                  percent: percent(reached, pageCount),
                })}
                {page !== null &&
                  since > 0 &&
                  ` · ${t("progress.since", { count: since })}`}
              </span>
            </div>
          )}
          <Field
            label={t("progress.date")}
            type="date"
            required
            max={todayIso()}
            value={date}
            onChange={(event) => setDate(event.target.value)}
          />
          {outranked && (
            <p className="text-ink-muted text-sm leading-5">
              {t("progress.outranked", {
                place: placeOf(outranked),
                date: format.date(fromIsoDate(outranked.date)),
              })}
            </p>
          )}
          {entries.length > 0 && (
            <details
              open={entriesOpen}
              onToggle={(event) => setEntriesOpen(event.currentTarget.open)}
              aria-labelledby={`${pageId}-entries`}
              className="group border-border border-y"
            >
              <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-3 text-sm [&::-webkit-details-marker]:hidden">
                <span id={`${pageId}-entries`} className="font-semibold">
                  {t("progress.entries")}
                </span>
                <span className="flex items-center gap-1.5 text-ink-muted">
                  {t("progress.entryCount", { count: entries.length })}
                  <ChevronDown
                    aria-hidden
                    size={16}
                    className="shrink-0 group-open:rotate-180"
                  />
                </span>
              </summary>
              <div className="flex flex-col gap-2 pt-1 pb-4">
                <p className="text-ink-muted text-sm leading-5">
                  {t("progress.entriesHint")}
                </p>
                <ul className="flex max-h-48 flex-col divide-y divide-border overflow-y-auto rounded-xl border border-border">
                  {entries.map((entry) => {
                    const text = placeOf(entry);
                    const day = format.date(fromIsoDate(entry.date));
                    return (
                      <li
                        key={entry.id}
                        className="flex items-center justify-between gap-3 py-1 pr-1.5 pl-3.5"
                      >
                        <span className="flex flex-col text-sm leading-5">
                          <span className="text-ink tabular-nums">{text}</span>
                          <span className="text-ink-muted">{day}</span>
                        </span>
                        <Button
                          variant="ghost"
                          className="size-11 shrink-0 px-0 text-ink-muted md:size-9"
                          aria-label={t("progress.removeEntry", {
                            place: text,
                            date: day,
                          })}
                          pending={
                            remove.isPending && remove.variables === entry.id
                          }
                          blocked={remove.isPending}
                          onClick={() => remove.mutate(entry.id)}
                        >
                          <Trash2 aria-hidden size={16} />
                        </Button>
                      </li>
                    );
                  })}
                </ul>
              </div>
            </details>
          )}
          <FormError>
            {beyondEnd
              ? t("refused.beyondEnd", { total: format.length(duration) })
              : save.error
                ? errorMessage(save.error)
                : remove.error
                  ? errorMessage(remove.error)
                  : undefined}
          </FormError>
          <DialogFooter>
            <Button
              type="submit"
              disabled={beyondEnd || unfilled || beyondLastPage}
              pending={save.isPending && save.variables === "save"}
              blocked={save.isPending}
            >
              {t("common:form.save")}
            </Button>
            <Button
              variant="secondary"
              disabled={!date}
              pending={save.isPending && save.variables === "finish"}
              blocked={save.isPending}
              onClick={() => save.mutate("finish")}
            >
              {t("progress.finished")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
