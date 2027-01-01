import {
  actionTimes,
  audiobookOnly,
  firstLine,
  fromIsoDate,
  reachedPercent,
  todayIso,
  undoFinish,
} from "@hootshelf/core";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { TFunction } from "i18next";
import {
  Bookmark,
  BookOpen,
  CircleCheck,
  CircleStop,
  MoreHorizontal,
} from "lucide-react";
import {
  type ReactNode,
  type RefObject,
  useEffect,
  useRef,
  useState,
} from "react";
import { useTranslation } from "react-i18next";
import { QueryError } from "../../components/shell/error-states";
import { Button, PlainButton } from "../../components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "../../components/ui/dropdown-menu";
import { FormError } from "../../components/ui/field";
import { HeldRow } from "../../components/ui/held-row";
import { Segmented } from "../../components/ui/segmented";
import { useToast } from "../../components/ui/toast";
import { api, unwrap } from "../../lib/api";
import { cn } from "../../lib/cn";
import { useFormat } from "../../lib/format";
import { useHeld } from "../../lib/held";
import { outlivesPage, whileHere } from "../../lib/page-left";
import { useErrorMessage } from "../../lib/use-error-message";
import { coverColor } from "../books/book-cover";
import type { BookDetail } from "../books/queries";
import { StatusLine } from "../books/status-line";
import { useEditRead } from "../finish/finish-provider";
import { BuyLink } from "./buy-link";
import {
  clearingKey,
  type Seen,
  statusKey,
  useClearStatus,
  useDropClearing,
  useHoldClearing,
  useIsCleared,
} from "./clear-status";
import { CurrentPlace } from "./current-place";
import { DateDialog } from "./date-dialog";
import { EditButton } from "./edit-button";
import { awaitMoves } from "./open-moves";
import { type Entry, PlaceNotSaved } from "./place-saver";
import { ProgressBar } from "./progress-bar";
import {
  type CurrentReading,
  householdQuery,
  type MyReading,
  myReadingQuery,
  refreshReading,
} from "./queries";
import { type ReachedTranslate, reachedText } from "./reached-text";
import { Stars } from "./stars";
import { useFinish } from "./use-finish";
import { useLogged } from "./use-logged";
import { YourReview } from "./your-review";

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
export function YourReading({ book }: { book: BookDetail }) {
  const { t } = useTranslation(["reading", "reader"]);
  const errorMessage = useErrorMessage();
  const queryClient = useQueryClient();
  const toast = useToast();
  const { data, error, refetch } = useQuery(myReadingQuery(book.id));
  const current = data?.current ?? null;
  const param = { bookId: book.id };

  const clearStatus = useClearStatus();
  const holdClearing = useHoldClearing(book);
  const dropClearing = useDropClearing();
  const isCleared = useIsCleared()(current);
  // The one that was cleared is another one by now, or was set again.
  const isOutdated =
    useHeld().has(clearingKey(book.id)) && current !== null && !isCleared;
  useEffect(() => {
    if (isOutdated) dropClearing(book.id);
  }, [isOutdated, dropClearing, book.id]);
  const menu = useRef<HTMLButtonElement>(null);
  const title = useRef<HTMLHeadingElement>(null);

  const putStatus = (status: Exclude<Status, "read">, ifCurrent?: Seen) =>
    unwrap(
      api.reading.books[":bookId"].$put(
        { param, json: { status, date: todayIso(), ifCurrent } },
        outlivesPage,
      ),
    );

  const putStartDate = (date: string | null) =>
    unwrap(
      api.reading.books[":bookId"]["start-date"].$put({
        param,
        json: { date },
      }),
    );

  /**
   * Turns the read-through that was seen into `status`, as if it had never
   * been the other one: `putStatus` alone could start a new one beside it.
   * For whoever clears a status and then picks another, and for an undo. One
   * `justFinished` keeps its review when it is only wanted from now on.
   */
  const correctStatus = async (
    { id, status: seen, startedOn }: Seen & Pick<CurrentReading, "startedOn">,
    status: Exclude<Status, "read">,
    { justFinished = false } = {},
  ) => {
    const isBeingRead: Seen = { id, status: "reading" };
    if (seen === "read") {
      const keepsReview = status !== "want" || justFinished;
      const reopened = await unwrap(
        api.reading.books[":bookId"].reopen.$post({
          param,
          json: {
            status: keepsReview ? "reading" : "want",
            ifCurrent: { id, status: seen },
          },
        }),
      );
      if (status === "reading") {
        return startedOn === null ? putStartDate(todayIso()) : reopened;
      }
      return keepsReview ? putStatus(status, isBeingRead) : reopened;
    }
    if (seen === "abandoned" && status === "want") {
      await putStatus("reading", { id, status: seen });
      const wanted = await putStatus(status, isBeingRead);
      // Being read in between gave it today's.
      return startedOn === null ? putStartDate(null) : wanted;
    }
    return putStatus(status, { id, status: seen });
  };

  const logPage = (entry: Entry) =>
    unwrap(
      api.reading.books[":bookId"].progress.$post(
        { param, json: entry },
        outlivesPage,
      ),
    );

  /** Offers to take back giving up the book, as finishing one does. */
  const offerUndoAbandon = (
    before: Pick<CurrentReading, "status"> | null,
    abandoned: CurrentReading | null,
  ) => {
    const plan = undoFinish(before);
    if (!plan || !abandoned) return;
    toast({
      message: t("abandonedToast.marked", { title: book.title }),
      undo: {
        ms: actionTimes.undo,
        onClick: () =>
          void (async () => {
            dropClearing(book.id);
            try {
              if (plan.kind === "reopen") {
                await correctStatus(abandoned, plan.status);
              } else {
                await clearStatus(book.id, abandoned);
              }
            } catch (error) {
              toast({ message: errorMessage(error as Error), tone: "error" });
            }
            await refreshReading(queryClient);
          })(),
      },
    });
  };

  const change = useMutation({
    mutationFn: async ({
      status,
      cleared,
    }: {
      status: Exclude<Status, "read">;
      cleared: CurrentReading | null;
    }) => {
      const before = current;
      const last = await whileHere(awaitMoves(book.id));
      const seen = last?.state.current ?? cleared;
      let state = await (seen
        ? correctStatus(seen, status, { justFinished: last !== undefined })
        : putStatus(status));
      // The page went with the finish, but is where the reader has been.
      if (last) state = await logPage(last.entry);
      if (status === "abandoned") offerUndoAbandon(before, state.current);
    },
    onSuccess: () => refreshReading(queryClient),
    // Half of a correction may have been saved.
    onError: () => void refreshReading(queryClient),
  });
  const finish = useFinish();
  const [isFinishedPressed, setIsFinishedPressed] = useState(false);

  if (!data) {
    return error && <QueryError error={error} onRetry={() => void refetch()} />;
  }
  const pending = change.isPending || finish.isPending;
  const failure = change.error ?? finish.error;
  // A second change waits for nothing to be saving; the controls stay enabled
  // so that the keyboard focus stays on them.
  const choose = (status: Status, byFinished = false) => {
    if (pending) return;
    // The clearing goes, unless it is being sent, which is waited for as well.
    if (isCleared && !dropClearing(book.id)) return;
    if (status === current?.status) return;
    setIsFinishedPressed(byFinished);
    if (status === "read") {
      change.reset();
      finish.mutate({ book, before: current });
    } else {
      finish.reset();
      change.mutate({ status, cleared: isCleared ? current : null });
    }
  };

  const shown = isCleared ? null : current;
  return (
    <section
      aria-labelledby="your-reading-title"
      className="flex flex-col gap-2 md:gap-4 md:rounded-xl md:border md:border-border md:bg-surface md:p-5"
    >
      <div className="flex min-h-11 items-center justify-between gap-3 md:min-h-7">
        <h2
          ref={title}
          id="your-reading-title"
          tabIndex={-1}
          className={cardTitle}
        >
          {t("book.title")}
        </h2>
        {shown && (
          <StatusMenu
            trigger={menu}
            current={shown}
            book={book}
            onClear={() => {
              if (!pending) holdClearing(shown);
            }}
          />
        )}
      </div>
      <Segmented
        kind="switch"
        label={t("book.status")}
        className="grid grid-cols-4"
        itemClassName="flex min-h-11 flex-col items-center justify-center gap-1 px-0.5 py-1.5 text-center text-[11px] leading-[14px] md:text-[13px] md:leading-4 lg:flex-row lg:gap-2"
        items={statuses.map((status) => {
          const Icon = statusIcons[status];
          return {
            value: status,
            label: (
              <>
                <Icon aria-hidden className="size-[18px] shrink-0" />
                <span className="min-w-0">
                  {status === "reading" && shown?.status === "read"
                    ? t("reader:readAgain")
                    : t(`statuses.${status}`)}
                </span>
              </>
            ),
            disabled: status === "abandoned" && shown?.status === "read",
          };
        })}
        value={shown?.status}
        onChange={choose}
      />
      <FormError>
        {failure && !(failure instanceof PlaceNotSaved)
          ? errorMessage(failure)
          : undefined}
      </FormError>
      {current && (
        <HeldRow
          as="div"
          held={statusKey(current)}
          label={t("book.cleared")}
          // Not one of the statuses, which the next Enter would set.
          focusAfter={() => menu.current ?? title.current}
          className="mt-1 flex flex-col gap-2 rounded-xl border border-border bg-surface px-3.5 py-3 md:mt-0 md:gap-4 md:border-0 md:bg-transparent md:p-0"
        >
          <StatusBody
            book={book}
            current={current}
            finish={
              <Button
                variant="secondary"
                // "Read" in the switch above finishes the book as well.
                pending={finish.isPending && isFinishedPressed}
                blocked={pending}
                onClick={() => choose("read", true)}
                className="h-[38px]"
              >
                {t("book.finished")}
              </Button>
            }
          />
          {data.onWishlist && <BuyLink book={book} />}
          <History book={book} earlier={data.earlier} />
        </HeldRow>
      )}
    </section>
  );
}

/** The rarely needed changes to the status, all of which can be undone. */
function StatusMenu({
  trigger,
  current,
  book,
  onClear,
}: {
  trigger: RefObject<HTMLButtonElement | null>;
  current: CurrentReading;
  book: BookDetail;
  onClear: () => void;
}) {
  const { t } = useTranslation("reading");
  const reopen = useReopen(book, current);
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        ref={trigger}
        aria-label={t("book.more")}
        className="-mr-2 flex size-11 cursor-pointer items-center justify-center rounded-lg text-ink-muted hover:bg-raised hover:text-ink md:size-9"
      >
        <MoreHorizontal aria-hidden size={18} />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        {current.status === "read" && (
          <DropdownMenuItem onSelect={reopen}>
            {t("book.notFinished")}
          </DropdownMenuItem>
        )}
        <DropdownMenuItem onSelect={onClear}>
          {t("book.clear")}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function StatusBody({
  book,
  current,
  finish,
}: {
  book: BookDetail;
  current: CurrentReading;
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
          <CurrentPlace
            // What another one was moved to is not where this one stands.
            key={current.id}
            readingId={current.id}
            book={{ ...book, audiobookOnly: audiobookOnly(book) }}
            page={current.page}
            time={current.time}
          />
          <StartDate bookId={book.id} startedOn={current.startedOn} />
          {finish}
        </>
      );
    case "read":
      return <YourReview book={book} current={current} />;
    case "abandoned":
      return (
        <>
          <Reached
            bookId={book.id}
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

/** Puts a finished book back to Reading, with Undo. */
function useReopen(book: BookDetail, current: CurrentReading) {
  const { t } = useTranslation("reading");
  const queryClient = useQueryClient();
  const toast = useToast();
  const errorMessage = useErrorMessage();
  const param = { bookId: book.id };
  const failed = (error: Error) =>
    toast({ message: errorMessage(error), tone: "error" });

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
      toast({
        message: t("book.notFinishedDone"),
        undo: { ms: actionTimes.undo, onClick: () => void finishAgain() },
      });
      return refreshReading(queryClient);
    },
    onError: failed,
  });
  return () => {
    if (!reopen.isPending) reopen.mutate();
  };
}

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
    <div className="flex items-center justify-between gap-x-3">
      <p className="text-[13px] text-ink-muted leading-5">
        {startedOn
          ? t("book.started", { date: format.date(fromIsoDate(startedOn)) })
          : t("book.startedUndated")}
      </p>
      <DateDialog
        bookId={bookId}
        value={startedOn}
        trigger={<EditButton label={t("book.changeStartDate")} />}
      />
    </div>
  );
}

/** The reading texts of `reachedText`, from the reading namespace. */
export function placeTranslate(t: TFunction<"reading">): ReachedTranslate {
  return (key, values) => t(key, values);
}

function Reached({
  bookId,
  pageCount,
  duration,
  ...listed
}: {
  bookId: string;
  page: number | null;
  time: number | null;
  pageCount: number | null;
  duration: number | null;
}) {
  const { t } = useTranslation("reading");
  const { page, time } = useLogged(bookId, listed);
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

function History({
  book,
  earlier,
}: {
  book: { id: string; title: string };
  earlier: MyReading["earlier"];
}) {
  const { t } = useTranslation("reading");
  const format = useFormat();
  const { edit, opening } = useEditRead();
  const last = earlier.find((r) => r.endedOn)?.endedOn;
  if (earlier.length === 0) return null;
  return (
    <div className="flex flex-col items-start gap-1 text-[13px] text-ink-muted leading-5">
      <p>
        {t("book.history", { count: earlier.length })}
        {last &&
          t("book.historyFinished", {
            month: format.monthYear(fromIsoDate(last)),
          })}
      </p>
      <ul>
        {earlier.map(({ id, status, endedOn }) => {
          const date = endedOn && format.date(fromIsoDate(endedOn));
          return (
            <li key={id}>
              <PlainButton
                pending={opening === id}
                onClick={() =>
                  edit({
                    book: { id: book.id, title: book.title },
                    readingId: id,
                  })
                }
                className="min-h-7 cursor-pointer underline underline-offset-2 hover:text-ink touch:min-h-11"
              >
                {!date
                  ? t("book.finishedUndated")
                  : status === "abandoned"
                    ? t("book.stoppedOn", { date })
                    : t("book.finishedOn", { date })}
              </PlainButton>
            </li>
          );
        })}
      </ul>
    </div>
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
