import {
  clock,
  finishesBook,
  fromIsoDate,
  outrankedBy,
  percent,
  todayIso,
} from "@hootshelf/core";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { ChevronDown, Trash2 } from "lucide-react";
import { type FormEvent, useId, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "../../components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
} from "../../components/ui/dialog";
import { Field, FormError } from "../../components/ui/field";
import { HeldRow } from "../../components/ui/held-row";
import { Segmented } from "../../components/ui/segmented";
import { TimeField } from "../../components/ui/time-field";
import { ApiError, api, unwrap } from "../../lib/api";
import { useFormat } from "../../lib/format";
import { useHeld } from "../../lib/held";
import { outlivesPage, whileHere } from "../../lib/page-left";
import { invalidateHeld, queryKeys } from "../../lib/query-keys";
import { useErrorMessage } from "../../lib/use-error-message";
import { pageNow } from "../finish/page-now";
import { awaitMoves, giveUpFailed } from "./open-moves";
import { type Place, PlaceNotSaved } from "./place-saver";
import { ProgressBar } from "./progress-bar";
import { type CurrentReading, fetchMyReading, refreshReading } from "./queries";
import { type ReachedTranslate, reachedText } from "./reached-text";
import { useConfirmFinished } from "./use-finish";
import { entryKeys, useLogged, useSendRemoved } from "./use-logged";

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
  start,
  onClose,
  closeFocus,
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
  /** What is filled in instead of the place reached so far. */
  start?: Place;
  onClose: () => void;
  /** What takes the focus when the dialog closes. */
  closeFocus: () => HTMLElement;
}) {
  const { t } = useTranslation(["reading", "common"]);
  const errorMessage = useErrorMessage();
  const format = useFormat();
  const queryClient = useQueryClient();
  const confirmFinished = useConfirmFinished();
  const pageId = useId();
  const { entries, logged, ...last } = useLogged(book.id, { page, time }, true);
  const [unit, setUnit] = useState<"page" | "time">(
    start
      ? "page" in start
        ? "page"
        : "time"
      : last.time === null
        ? "page"
        : "time",
  );
  // The main field takes the cursor when the dialog opens, not when the
  // unit changes, so the cursor stays on the unit's choice.
  const [unitChanged, setUnitChanged] = useState(false);
  const [typedPage, setTypedPage] = useState(
    start && "page" in start ? String(start.page) : undefined,
  );
  const [typedTime, setTypedTime] = useState<number | null | undefined>(
    start && "time" in start ? start.time : undefined,
  );
  const [totalPages, setTotalPages] = useState("");
  const [date, setDate] = useState(todayIso);
  const [entriesOpen, setEntriesOpen] = useState(false);
  const [noted, setNoted] = useState(false);

  const { hold, has } = useHeld();
  const sendRemoved = useSendRemoved();
  const isRemoved = (id: string) => has(entryKeys(book.id, id)[0]);
  const summary = useRef<HTMLElement>(null);
  const newPage = typedPage ?? String(last.page ?? "");
  const newTime = typedTime === undefined ? last.time : typedTime;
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

  const remove = (id: string, name: string) =>
    hold({
      keys: entryKeys(book.id, id),
      name,
      send: (init) =>
        unwrap(
          api.reading.books[":bookId"].progress[":id"].$delete(
            { param: { bookId: book.id, id } },
            { init },
          ),
        ),
      refresh: () =>
        invalidateHeld(queryClient, "reading", queryKeys.reading.book(book.id)),
    });

  const reasonOf = (error: Error) =>
    error instanceof ApiError && error.code === "ends_before_start"
      ? t("refused.endsBeforeStart")
      : errorMessage(error);

  const pageCount = book.pageCount ?? (Number(totalPages) || undefined);
  const save = useMutation({
    onMutate: pageNow,
    mutationFn: async (mode: "save" | "finish") => {
      // Its undo would be taken for one of what is saved here. A page that has
      // failed is in the field here, as it was or corrected.
      const last = await whileHere(
        awaitMoves(book.id, { retries: mode === "finish" }),
      ).catch((error) => {
        // One that would not count leads to this dialog, so it is no hindrance.
        if (!(error instanceof PlaceNotSaved) || error.reason) throw error;
      });
      // One that has only just arrived may stay the latest, which the note
      // says first. Without an answer this place is saved all the same.
      if (mode === "save" && start && !last && !outranked) {
        const fresh = await whileHere(
          fetchMyReading(book.id, AbortSignal.timeout(4000)).catch(() => null),
        );
        const entries = fresh?.current?.entries ?? [];
        if (outrankedIn(entries.filter(({ id }) => !isRemoved(id)))) {
          await refreshReading(queryClient);
          return null;
        }
      }
      const isLastPage = !inTime && finishesBook(Number(newPage), pageCount);
      // The one on its way has finished the book, so this is about the day.
      const finished = mode === "finish" || (last && isLastPage);
      if (finished || isLastPage) {
        await whileHere(sendRemoved(book.id));
      }
      const param = { bookId: book.id };
      const added = book.pageCount ? undefined : pageCount;
      const saving = unwrap(
        finished
          ? api.reading.books[":bookId"].finish.$post(
              { param, json: { date, pageCount: added } },
              outlivesPage,
            )
          : api.reading.books[":bookId"].progress.$post(
              {
                param,
                json: {
                  date,
                  // Without it, a book just finished takes no more places.
                  readingId: last?.entry.readingId,
                  ...(inTime && newTime !== null
                    ? { time: newTime }
                    : { page: Number(newPage), pageCount: added }),
                },
              },
              outlivesPage,
            ),
      );
      try {
        return { state: await saving };
      } catch (error) {
        if (!last) throw error;
        // The book is read all the same, and the dialog goes with its bar.
        return { state: last.state, refusal: reasonOf(error as Error) };
      }
    },
    onSuccess: async (saved, mode, at) => {
      await refreshReading(queryClient);
      if (!saved) return;
      const { state, refusal } = saved;
      if (mode === "save") giveUpFailed(book.id);
      onClose();
      // "I finished the book", or the last page, which finishes it too.
      if (state.current?.status === "read") {
        confirmFinished({
          at,
          book,
          before: { status: "reading" },
          state,
          refusal,
        });
      }
    },
  });

  const reached = Number(newPage);
  const { duration } = book;
  const inTime = duration !== null && (timeOnly || unit === "time");
  const beyondLastPage =
    !inTime && !!book.pageCount && newPage !== "" && reached > book.pageCount;
  const errorId = `${pageId}-error`;
  // What is said beside the place is behind the dialog.
  const failure =
    save.error instanceof PlaceNotSaved ? save.error.reason : save.error;

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (beyondLastPage) return;
    save.mutate("save");
  };

  const since = reached - (last.page ?? 0);
  const beyondEnd = inTime && newTime !== null && newTime > duration;
  const unfilled = inTime && newTime === null;
  const outrankedIn = (others: CurrentReading["entries"]) =>
    outrankedBy(
      others,
      {
        date,
        page: inTime ? null : reached,
        time: inTime ? newTime : null,
      },
      { pageCount: pageCount ?? null, duration },
    );
  const timeReached = newTime ?? 0;
  // A lower page than one already logged that day saves, but does not count.
  const outranked =
    !beyondEnd &&
    !beyondLastPage &&
    date &&
    (inTime ? newTime !== null : newPage !== "")
      ? outrankedIn(logged)
      : undefined;
  // The note points at the list, so it opens it. It stays open when the note
  // goes, as that happens by removing an entry from it.
  if (noted !== !!outranked) {
    setNoted(!!outranked);
    if (outranked) setEntriesOpen(true);
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        title={t("progress.title")}
        layout="sheet"
        closeFocus={closeFocus}
      >
        <p className="-mt-4 text-ink-muted text-sm leading-5">{book.title}</p>
        <form noValidate onSubmit={submit} className="flex flex-col gap-[18px]">
          {duration !== null && !timeOnly && (
            <Segmented
              kind="choice"
              name={`${pageId}-unit`}
              label={t("progress.unit")}
              className="grid grid-cols-2"
              itemClassName="flex items-center justify-center px-2 text-center"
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
                  onChange={setTypedTime}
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
                  onChange={(event) => setTypedPage(event.target.value)}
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
                {last.time !== null &&
                  newTime > last.time &&
                  ` · ${t("progress.sinceTime", { amount: format.length(newTime - last.time) })}`}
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
                {last.page !== null &&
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
              {/* biome-ignore lint/a11y/noStaticElementInteractions: it is pressed like a button */}
              <summary
                ref={summary}
                // The browser tells of it only in a while, by when the note may
                // have opened the list: `onToggle` would fold that again.
                onClick={(event) => {
                  event.preventDefault();
                  setEntriesOpen(!entriesOpen);
                }}
                className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-3 text-sm [&::-webkit-details-marker]:hidden"
              >
                <span id={`${pageId}-entries`} className="font-semibold">
                  {t("progress.entries")}
                </span>
                <span className="flex items-center gap-1.5 text-ink-muted">
                  {t("progress.entryCount", { count: logged.length })}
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
                    const text = placeOf(entry) ?? "";
                    const day = format.date(fromIsoDate(entry.date));
                    return (
                      <HeldRow
                        key={entry.id}
                        held={entryKeys(book.id, entry.id)[0]}
                        label={t("progress.entryRemoved", { place: text })}
                        // "Save" is next, where Enter would log page 0.
                        focusAfter={
                          logged.length === 0
                            ? () => summary.current
                            : undefined
                        }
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
                          onClick={() => remove(entry.id, text)}
                        >
                          <Trash2 aria-hidden size={16} />
                        </Button>
                      </HeldRow>
                    );
                  })}
                </ul>
              </div>
            </details>
          )}
          <FormError>
            {beyondEnd
              ? t("refused.beyondEnd", { total: format.length(duration) })
              : failure
                ? reasonOf(failure)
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
