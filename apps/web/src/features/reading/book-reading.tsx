import {
  audiobookOnly,
  firstLine,
  fromIsoDate,
  reachedPercent,
  todayIso,
  undoFinish,
} from "@hootshelf/core";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import type { TFunction } from "i18next";
import { Bookmark, BookOpen, CircleCheck, CircleStop } from "lucide-react";
import { type ReactNode, useId, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { QueryError } from "../../components/shell/error-states";
import { Button } from "../../components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogFooter,
  DialogTrigger,
} from "../../components/ui/dialog";
import { FormError } from "../../components/ui/field";
import { Segmented } from "../../components/ui/segmented";
import { useToast } from "../../components/ui/toast";
import { api, unwrap } from "../../lib/api";
import { cn } from "../../lib/cn";
import { useFormat } from "../../lib/format";
import { useErrorMessage } from "../../lib/use-error-message";
import { coverColor } from "../books/book-cover";
import type { BookDetail } from "../books/queries";
import { StatusLine } from "../books/status-line";
import { BuyLink } from "./buy-link";
import { DateDialog } from "./date-dialog";
import { ProgressBar } from "./progress-bar";
import { ProgressDialog } from "./progress-dialog";
import {
  type CurrentReading,
  householdQuery,
  type MyReading,
  myReadingQuery,
  refreshReading,
} from "./queries";
import { type ReachedTranslate, reachedText } from "./reached-text";
import { Stars, YourReview } from "./review";
import { useFinish } from "./use-finish";

const statuses = ["want", "reading", "read", "abandoned"] as const;
type Status = (typeof statuses)[number];

const statusIcons = {
  want: Bookmark,
  reading: BookOpen,
  read: CircleCheck,
  abandoned: CircleStop,
};

const cardTitle =
  "font-semibold text-ink-muted text-xs uppercase leading-[18px] tracking-[0.06em] md:leading-4";

/** The "Reading" card of the book page. */
export function YourReading({
  book,
  canOpen,
}: {
  book: BookDetail;
  /** The header has a Read or Listen button, which stays the only filled one. */
  canOpen: boolean;
}) {
  const { t } = useTranslation(["reading", "reader"]);
  const errorMessage = useErrorMessage();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const toast = useToast();
  const { data, error, refetch } = useQuery(myReadingQuery(book.id));
  const current = data?.current ?? null;
  const param = { bookId: book.id };

  const clearStatus = async () => {
    const { bookKept } = await unwrap(
      api.reading.books[":bookId"].$delete({ param }),
    );
    if (!bookKept) await navigate({ to: "/reading", replace: true });
  };
  const putStatus = (status: Exclude<Status, "read">) =>
    unwrap(
      api.reading.books[":bookId"].$put({
        param,
        json: { status, date: todayIso() },
      }),
    );

  /** Offers to take back giving up the book, as finishing one does. */
  const offerUndoAbandon = (
    before: Pick<CurrentReading, "status"> | null,
    abandonedId: string | undefined,
  ) => {
    const plan = undoFinish(before);
    if (!plan || !abandonedId) return;
    toast({
      message: t("abandonedToast.marked", { title: book.title }),
      actions: [
        {
          label: t("finishedToast.undo"),
          onClick: () =>
            void (async () => {
              try {
                if (plan.kind === "reopen") {
                  await unwrap(
                    api.reading.books[":bookId"].$put({
                      param,
                      json: {
                        status: plan.status,
                        date: todayIso(),
                        ifCurrent: { id: abandonedId, status: "abandoned" },
                      },
                    }),
                  );
                } else {
                  await clearStatus();
                }
              } catch (error) {
                toast({ message: errorMessage(error as Error) });
              }
              await refreshReading(queryClient);
            })(),
        },
      ],
    });
  };

  const change = useMutation({
    mutationFn: async (status: Exclude<Status, "read"> | null) => {
      if (status === null) return void (await clearStatus());
      const before = current;
      const state = await putStatus(status);
      if (status === "abandoned") offerUndoAbandon(before, state.current?.id);
    },
    onSuccess: () => refreshReading(queryClient),
  });
  const finish = useFinish();

  if (!data) {
    return error && <QueryError error={error} onRetry={() => void refetch()} />;
  }
  const pending = change.isPending || finish.isPending;
  // A second change waits for nothing to be saving; the controls stay enabled
  // so that the keyboard focus stays on them.
  const choose = (status: Status) => {
    if (pending || status === current?.status) return;
    if (status === "read") {
      change.reset();
      finish.mutate({ book, before: current });
    } else {
      finish.reset();
      change.mutate(status);
    }
  };

  return (
    <section
      aria-labelledby="your-reading-title"
      className="flex flex-col gap-2 md:gap-4 md:rounded-xl md:border md:border-border md:bg-surface md:p-5"
    >
      <div className="flex min-h-11 items-center justify-between gap-3 md:min-h-7">
        <h2 id="your-reading-title" className={cardTitle}>
          {t("book.title")}
        </h2>
        {current && (
          <ClearStatus
            current={current}
            book={book}
            onClear={() => {
              if (!pending) change.mutate(null);
            }}
          />
        )}
      </div>
      <Segmented
        kind="switch"
        label={t("book.status")}
        className="grid grid-cols-4 md:rounded-[9px]"
        itemClassName="flex min-h-11 flex-col items-center justify-center gap-1 px-0.5 py-1.5 text-center text-[11px] leading-[14px] md:rounded-md md:text-[13px] md:leading-4 lg:flex-row lg:gap-2"
        items={statuses.map((status) => {
          const Icon = statusIcons[status];
          return {
            value: status,
            label: (
              <>
                <Icon aria-hidden className="size-[18px] shrink-0" />
                <span className="min-w-0">
                  {status === "reading" && current?.status === "read"
                    ? t("reader:readAgain")
                    : t(`statuses.${status}`)}
                </span>
              </>
            ),
            disabled: status === "abandoned" && current?.status === "read",
          };
        })}
        value={current?.status}
        onChange={choose}
      />
      <FormError>
        {change.error
          ? errorMessage(change.error)
          : finish.error
            ? errorMessage(finish.error)
            : undefined}
      </FormError>
      {current && (
        <div className="mt-1 flex flex-col gap-2 rounded-xl border border-border bg-surface px-3.5 py-3 md:mt-0 md:gap-4 md:border-0 md:bg-transparent md:p-0">
          <StatusBody
            book={book}
            current={current}
            canOpen={canOpen}
            finish={
              <Button
                variant="secondary"
                onClick={() => choose("read")}
                className="h-[38px] flex-[1_1_100px]"
              >
                {t("book.finished")}
              </Button>
            }
          />
          {data.onWishlist && <BuyLink book={book} />}
          <History earlier={data.earlier} />
        </div>
      )}
    </section>
  );
}

/** Asks first unless clearing loses no more than a plain status. */
function ClearStatus({
  current,
  book,
  onClear,
}: {
  current: CurrentReading;
  book: BookDetail;
  onClear: () => void;
}) {
  const { t } = useTranslation("reading");
  const { t: tCommon } = useTranslation("common");
  const cancel = useRef<HTMLButtonElement>(null);
  const textId = useId();
  const format = useFormat();
  const [open, setOpen] = useState(false);
  const date = (value: string) => format.date(fromIsoDate(value));
  const button = (onClick?: () => void) => (
    <button
      type="button"
      onClick={onClick}
      className="h-11 cursor-pointer pl-4 font-semibold text-accent text-sm hover:text-accent-hover md:h-7 md:pl-0 md:text-[13px]"
    >
      {t("book.clear")}
    </button>
  );
  const place = reachedText(
    { ...current, pageCount: book.pageCount, duration: book.duration },
    placeTranslate(t),
  );
  const ask =
    place !== null ||
    current.startedOn !== null ||
    current.status === "read" ||
    current.status === "abandoned";
  if (!ask) return button(onClear);

  const removed = [
    t("book.clearStatus", { status: t(`statuses.${current.status}`) }),
    current.startedOn && t("book.started", { date: date(current.startedOn) }),
    place !== null && t("book.clearReached", { place }),
    current.status === "read" &&
      (current.endedOn
        ? t("book.finishedOn", { date: date(current.endedOn) })
        : t("book.finishedUndated")),
    current.status === "abandoned" &&
      current.endedOn &&
      t("book.stoppedOn", { date: date(current.endedOn) }),
  ].filter((item) => typeof item === "string");

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>{button()}</DialogTrigger>
      <DialogContent
        title={t("book.clearTitle")}
        describedBy={textId}
        initialFocus={cancel}
      >
        <div id={textId} className="flex flex-col gap-2 text-sm">
          <p>{t("book.clearText")}</p>
          <ul className="list-disc pl-5">
            {removed.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        </div>
        <DialogFooter>
          <Button
            variant="dangerSolid"
            onClick={() => {
              setOpen(false);
              onClear();
            }}
          >
            {t("book.clear")}
          </Button>
          <DialogClose asChild>
            <Button ref={cancel} variant="secondary">
              {tCommon("form.cancel")}
            </Button>
          </DialogClose>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function StatusBody({
  book,
  current,
  canOpen,
  finish,
}: {
  book: BookDetail;
  current: CurrentReading;
  canOpen: boolean;
  /** The "Finished" button. */
  finish: ReactNode;
}) {
  const { t } = useTranslation("reading");
  const format = useFormat();
  const date = (value: string) => format.date(fromIsoDate(value));
  const info = "text-[13px] text-ink-muted leading-5";

  switch (current.status) {
    case "want":
      return (
        <p className={info}>
          {t("book.wantSince", { date: format.date(current.createdAt) })}
        </p>
      );
    case "reading":
      return (
        <>
          <Reached
            page={current.page}
            time={current.time}
            pageCount={book.pageCount}
            duration={book.duration}
          />
          <StartDate bookId={book.id} startedOn={current.startedOn} />
          <div className="flex flex-wrap gap-2">
            <ProgressDialog
              book={book}
              page={current.page}
              time={current.time}
              timeOnly={audiobookOnly(book)}
              trigger={
                <Button
                  variant={canOpen ? "secondary" : "primary"}
                  className="h-[38px] flex-[1_1_140px]"
                >
                  {t("book.updateProgress")}
                </Button>
              }
            />
            {finish}
          </div>
        </>
      );
    case "read":
      return (
        <>
          <div className="flex flex-wrap items-center justify-between gap-x-3">
            <p className="font-semibold text-[15px] leading-[22px]">
              {current.endedOn
                ? t("book.finishedOn", { date: date(current.endedOn) })
                : t("book.finishedUndated")}
            </p>
            <DateDialog
              bookId={book.id}
              kind="finish"
              value={current.endedOn}
              trigger={
                <button type="button" className={textButton}>
                  {t("book.changeDate")}
                </button>
              }
            />
            <StartDate bookId={book.id} startedOn={current.startedOn} />
          </div>
          <YourReview book={book} current={current} />
          <NotFinished book={book} current={current} />
        </>
      );
    case "abandoned":
      return (
        <>
          <Reached
            page={current.page}
            time={current.time}
            pageCount={book.pageCount}
            duration={book.duration}
          />
          {current.endedOn && (
            <p className={info}>
              {t("book.stoppedOn", { date: date(current.endedOn) })}
            </p>
          )}
        </>
      );
  }
}

/**
 * Puts a finished book back to Reading: at once, with Undo, unless a rating or
 * a note would go with it.
 */
function NotFinished({
  book,
  current,
}: {
  book: BookDetail;
  current: CurrentReading;
}) {
  const { t } = useTranslation("reading");
  const { t: tCommon } = useTranslation("common");
  const queryClient = useQueryClient();
  const toast = useToast();
  const errorMessage = useErrorMessage();
  const cancel = useRef<HTMLButtonElement>(null);
  const textId = useId();
  const [asking, setAsking] = useState(false);
  const param = { bookId: book.id };
  const failed = (error: Error) => toast({ message: errorMessage(error) });
  const losesReview = current.rating !== null || current.note !== null;

  const finishAgain = async () => {
    try {
      await unwrap(
        api.reading.books[":bookId"].finish.$post({
          param,
          json: {
            date: current.endedOn,
            ifCurrent: { id: current.id, status: "reading" },
          },
        }),
      );
    } catch (error) {
      failed(error as Error);
    }
    await refreshReading(queryClient);
  };
  const reopen = useMutation({
    mutationFn: () =>
      unwrap(
        api.reading.books[":bookId"].reopen.$post({
          param,
          json: {
            status: "reading",
            ifCurrent: { id: current.id, status: "read" },
          },
        }),
      ),
    onSuccess: () => {
      // Undo could not bring back a rating or a note.
      if (!losesReview) {
        toast({
          message: t("book.notFinishedDone"),
          actions: [
            {
              label: t("finishedToast.undo"),
              onClick: () => void finishAgain(),
            },
          ],
        });
      }
      return refreshReading(queryClient);
    },
    onError: failed,
  });
  const button = (onClick?: () => void) => (
    <button
      type="button"
      onClick={onClick}
      className={cn(textButton, "self-start")}
    >
      {t("book.notFinished")}
    </button>
  );
  const send = () => {
    if (!reopen.isPending) reopen.mutate();
  };
  if (!losesReview) return button(send);

  return (
    <Dialog open={asking} onOpenChange={setAsking}>
      <DialogTrigger asChild>{button()}</DialogTrigger>
      <DialogContent
        title={t("book.notFinishedTitle")}
        describedBy={textId}
        initialFocus={cancel}
      >
        <p id={textId} className="text-sm">
          {t("book.notFinishedText")}
        </p>
        <DialogFooter>
          <Button
            variant="dangerSolid"
            onClick={() => {
              setAsking(false);
              send();
            }}
          >
            {t("book.notFinished")}
          </Button>
          <DialogClose asChild>
            <Button ref={cancel} variant="secondary">
              {tCommon("form.cancel")}
            </Button>
          </DialogClose>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

const textButton =
  "h-11 cursor-pointer font-semibold text-accent text-sm hover:text-accent-hover md:h-7 md:text-[13px]";

function StartDate({
  bookId,
  startedOn,
}: {
  bookId: string;
  startedOn: string | null;
}) {
  const { t } = useTranslation("reading");
  const format = useFormat();
  return (
    <div className="flex w-full flex-wrap items-center justify-between gap-x-3">
      <p className="text-[13px] text-ink-muted leading-5">
        {startedOn
          ? t("book.started", { date: format.date(fromIsoDate(startedOn)) })
          : t("book.startedUndated")}
      </p>
      <DateDialog
        bookId={bookId}
        kind="start"
        value={startedOn}
        trigger={
          <button type="button" className={textButton}>
            {t("book.changeStartDate")}
          </button>
        }
      />
    </div>
  );
}

/** The reading texts of `reachedText`, from the reading namespace. */
export function placeTranslate(t: TFunction<"reading">): ReachedTranslate {
  return (key, values) => t(key, values);
}

export function Reached({
  page,
  time,
  pageCount,
  duration,
}: {
  page: number | null;
  time: number | null;
  pageCount: number | null;
  duration: number | null;
}) {
  const { t } = useTranslation("reading");
  const reached = { page, time, pageCount, duration };
  const place = reachedText(reached, placeTranslate(t));
  if (place === null) {
    return (
      <p className="text-[13px] text-ink-muted leading-5">
        {t("book.noProgress")}
      </p>
    );
  }
  const value = reachedPercent({ page, time }, { pageCount, duration });
  if (value === null) {
    return <p className="font-semibold text-[15px] leading-[22px]">{place}</p>;
  }
  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-baseline justify-between gap-3">
        <span className="font-semibold text-[15px] leading-[22px]">
          {place}
        </span>
        <span className="text-ink-muted text-sm leading-5">
          {t("percent", { percent: value })}
        </span>
      </div>
      <ProgressBar value={value} />
    </div>
  );
}

function History({ earlier }: { earlier: MyReading["earlier"] }) {
  const { t } = useTranslation("reading");
  const format = useFormat();
  const last = earlier.find((r) => r.endedOn)?.endedOn;
  if (earlier.length === 0) return null;
  return (
    <p className="text-[13px] text-ink-muted leading-5">
      {t("book.history", { count: earlier.length })}
      {last &&
        t("book.historyFinished", {
          month: format.monthYear(fromIsoDate(last)),
        })}
    </p>
  );
}

/** The other household members' status for the book; hidden when none. */
export function HouseholdReading({
  book,
  className,
}: {
  book: BookDetail;
  className?: string;
}) {
  const { t } = useTranslation("reading");
  const format = useFormat();
  const { data: members = [] } = useQuery(householdQuery(book.id));
  if (members.length === 0) return null;

  const describe = (member: (typeof members)[number]) => {
    if (member.status === "read") {
      if (!member.endedOn) return t("statuses.read");
      const month = format.monthYear(fromIsoDate(member.endedOn));
      return (
        <StatusLine icon="finished" label={t("household.readOn", { month })}>
          {month}
        </StatusLine>
      );
    }
    if (member.status === "reading" && member.startedOn) {
      return t("household.readingSince", {
        date: format.date(fromIsoDate(member.startedOn)),
      });
    }
    return t(`statuses.${member.status}`);
  };

  return (
    <section
      aria-labelledby="household-title"
      className={cn(
        "flex flex-col gap-3.5 rounded-xl border border-border bg-surface p-4 md:p-5",
        className,
      )}
    >
      <h2 id="household-title" className={cardTitle}>
        {t("household.title")}
      </h2>
      <ul className="flex flex-col gap-3">
        {members.map((member) => (
          <li key={member.user.id} className="flex items-center gap-3">
            <span
              aria-hidden
              className="flex size-8 shrink-0 items-center justify-center rounded-full font-semibold text-sm text-white"
              style={{ background: coverColor(member.user.id) }}
            >
              {member.user.name.charAt(0).toUpperCase()}
            </span>
            <div className="flex min-w-0 flex-col gap-0.5">
              <span className="font-semibold text-sm leading-5">
                {member.user.name}
              </span>
              <span className="text-[13px] text-ink-muted leading-[18px]">
                {describe(member)}
              </span>
              {member.rating !== null && <Stars rating={member.rating} />}
              {member.note && (
                <span className="truncate text-[13px] leading-[18px]">
                  {firstLine(member.note)}
                </span>
              )}
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
