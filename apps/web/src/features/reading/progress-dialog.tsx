import { clock, todayIso } from "@hootshelf/core";
import { useMutation, useQueryClient } from "@tanstack/react-query";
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
import { TimeField } from "../../components/ui/time-field";
import { api, unwrap } from "../../lib/api";
import { cn } from "../../lib/cn";
import { useFormat } from "../../lib/format";
import { useErrorMessage } from "../../lib/use-error-message";
import { refreshCatalogue } from "../books/queries";
import { ProgressBar } from "./progress-bar";
import { percent, refreshReading } from "./queries";
import { useConfirmFinished } from "./use-finish";

/**
 * Logs progress on a book, or finishes it. Offered only while the book is
 * being read, so a finish from here can always go back to reading.
 */
export function ProgressDialog({
  book,
  page,
  time,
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

  const pageCount = book.pageCount ?? (Number(totalPages) || undefined);
  const save = useMutation({
    mutationFn: async (mode: "save" | "finish" | "correct") => {
      const finished = mode === "finish";
      // The typed number is the edition's page count: save it first.
      if (mode === "correct") {
        await unwrap(
          api.books[":id"].$patch({
            param: { id: book.id },
            json: { pageCount: reached },
          }),
        );
        await refreshCatalogue(queryClient);
      }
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
                unit === "time" && newTime !== null
                  ? { date, time: newTime }
                  : { date, page: Number(newPage), pageCount: added },
            }),
      );
    },
    onSuccess: async (state, mode) => {
      await refreshReading(queryClient);
      setOpen(false);
      if (mode === "finish") {
        confirmFinished({
          book,
          before: { status: "reading" },
          finished: state.current,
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
    save.reset();
  };

  const reached = Number(newPage);
  const beyondLastPage =
    unit === "page" &&
    !!book.pageCount &&
    newPage !== "" &&
    reached > book.pageCount;
  const errorId = `${pageId}-error`;

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (beyondLastPage) return;
    save.mutate("save");
  };

  const since = reached - (page ?? 0);
  const { duration } = book;
  const inTime = unit === "time" && duration !== null;
  const beyondEnd = inTime && newTime !== null && newTime > duration;
  const unfilled = inTime && newTime === null;
  const timeReached = newTime ?? 0;

  return (
    <Dialog open={open} onOpenChange={openChange}>
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent
        title={t("progress.title")}
        closeLabel={t("common:form.cancel")}
        layout="sheet"
      >
        <p className="-mt-4 text-ink-muted text-sm leading-5">{book.title}</p>
        <form noValidate onSubmit={submit} className="flex flex-col gap-[18px]">
          {duration !== null && (
            <fieldset
              aria-label={t("progress.unit")}
              className="grid min-w-0 grid-cols-2 gap-0.5 rounded-[11px] bg-[#eceee9] p-[3px] md:rounded-[9px]"
            >
              {(["page", "time"] as const).map((choice) => (
                <label
                  key={choice}
                  className={cn(
                    "relative flex h-11 cursor-pointer items-center justify-center rounded-lg text-[13px] leading-4 has-[:focus-visible]:outline-2 md:h-8 md:rounded-md",
                    unit === choice
                      ? "bg-surface font-semibold text-ink"
                      : "font-medium text-ink-nav",
                  )}
                >
                  <input
                    type="radio"
                    name={`${pageId}-unit`}
                    checked={unit === choice}
                    onChange={() => {
                      setUnit(choice);
                      setUnitChanged(true);
                    }}
                    className="absolute inset-0 size-full cursor-pointer opacity-0"
                  />
                  {t(
                    choice === "page"
                      ? "progress.unitPage"
                      : "progress.unitTime",
                  )}
                </label>
              ))}
            </fieldset>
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
                <div
                  id={errorId}
                  className="flex flex-wrap items-baseline gap-x-3 text-sm"
                >
                  <p role="alert" className="text-danger">
                    {t("progress.beyondLastPage", { count: book.pageCount })}
                  </p>
                  <Button
                    variant="ghost"
                    className="h-auto px-0 text-accent hover:bg-transparent hover:underline"
                    disabled={save.isPending}
                    onClick={() => save.mutate("correct")}
                  >
                    {t("progress.myEdition", { page: reached })}
                  </Button>
                </div>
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
          {!inTime && pageCount && newPage !== "" && (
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
            value={date}
            onChange={(event) => setDate(event.target.value)}
          />
          <FormError>
            {beyondEnd
              ? t("refused.beyondEnd", { total: format.length(duration) })
              : save.error
                ? errorMessage(save.error)
                : undefined}
          </FormError>
          <DialogFooter>
            <Button
              type="submit"
              disabled={save.isPending || beyondEnd || unfilled}
            >
              {t("common:form.save")}
            </Button>
            <Button
              variant="secondary"
              disabled={save.isPending || !date}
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
