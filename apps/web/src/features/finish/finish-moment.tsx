import {
  actionTimes,
  audiobookOnly,
  fromIsoDate,
  maxReviewNote,
  momentTexts,
  ownedFormats,
  type ReadFormat,
  readFormats,
  toneOf,
  undoFinish,
} from "@hootshelf/core";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, Target } from "lucide-react";
import { type CSSProperties, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "../../components/ui/button";
import { DateChip } from "../../components/ui/date-chip";
import { Dialog, DialogContent } from "../../components/ui/dialog";
import { FormError } from "../../components/ui/field";
import { Segmented } from "../../components/ui/segmented";
import { useToast } from "../../components/ui/toast";
import { ApiError, api, unwrap } from "../../lib/api";
import { fly } from "../../lib/fly";
import { useFormat } from "../../lib/format";
import { outlivesPage } from "../../lib/page-left";
import { roomColor } from "../../lib/room";
import { sessionQuery } from "../../lib/session";
import { useErrorMessage } from "../../lib/use-error-message";
import { useToday } from "../../lib/use-today";
import { BookCover } from "../books/book-cover";
import { bookQuery } from "../books/queries";
import { useDropClearing } from "../reading/clear-status";
import { awaitMoves } from "../reading/open-moves";
import {
  type CurrentReading,
  myReadingQuery,
  refreshReading,
} from "../reading/queries";
import { StarPicker } from "../reading/stars";
import { useUndoFinish } from "../reading/undo-finish";
import { statisticsQuery } from "../statistics/queries";
import { NextBooks } from "./next-books";
import { nextBooksQuery } from "./queries";

/** The read-through before a finish, as `undoFinish` takes it; null for none. */
export type Before = Pick<CurrentReading, "status"> | null;

type Read = Pick<
  CurrentReading,
  "id" | "status" | "startedOn" | "endedOn" | "rating" | "note" | "format"
>;

export type Moment = {
  book: { id: string; title: string };
  readingId: string;
  /** The book was just finished; without it an earlier read is edited. */
  finished?: {
    /** Left out when it is not known: nothing is offered to be taken back. */
    before?: Before;
    read: Read;
    borrowedFrom: string | null;
    /** Why a change that came with the finish was not saved. */
    refusal?: string;
  };
  /** A note that could not be saved, brought back to be tried again. */
  draft?: string;
};

type Control = "stars" | "format" | "note" | "day" | "start";

/** A note is kept this long after the last key. */
const noteRest = 1000;

const request = () => ({
  init: { ...outlivesPage.init, signal: AbortSignal.timeout(20_000) },
});

/** The window of a finished book: every choice saves itself. */
export function FinishMoment({
  moment,
  onClose,
  onReopen,
}: {
  moment: Moment;
  onClose: () => void;
  /** Brings the window back with a note that was not saved. */
  onReopen: (draft: string) => void;
}) {
  const { book, readingId, finished } = moment;
  const mine = useQuery(myReadingQuery(book.id));
  const found = [mine.data?.current, ...(mine.data?.earlier ?? [])].find(
    (read) => read?.id === readingId,
  );
  // Until the answer after the finish is there, the one before says "reading".
  const read =
    finished && found?.status !== "read" ? finished.read : (found ?? undefined);
  if (!read) return null;
  return (
    <Choices
      key={readingId}
      moment={moment}
      read={read}
      isCurrent={finished !== undefined || mine.data?.current?.id === readingId}
      borrowedFrom={finished?.borrowedFrom ?? mine.data?.borrowedFrom ?? null}
      onClose={onClose}
      onReopen={onReopen}
    />
  );
}

function Choices({
  moment: { book, readingId, finished, draft },
  read,
  isCurrent,
  borrowedFrom,
  onClose,
  onReopen,
}: {
  moment: Moment;
  read: Read;
  isCurrent: boolean;
  borrowedFrom: string | null;
  onClose: () => void;
  onReopen: (draft: string) => void;
}) {
  const { t } = useTranslation(["finish", "reading", "library", "common"]);
  const format = useFormat();
  const today = useToday();
  const toast = useToast();
  const errorMessage = useErrorMessage();
  const queryClient = useQueryClient();
  const dropClearing = useDropClearing();
  const undo = useUndoFinish();
  const param = { bookId: book.id };
  const cover = useRef<HTMLDivElement>(null);
  const [openedAt] = useState(Date.now);

  const { data: details } = useQuery(bookQuery(book.id));
  const { data: session } = useQuery(sessionQuery);
  const [changes, setChanges] = useState<Partial<Read>>({});
  const shown = { ...read, ...changes };
  const year = Number((shown.endedOn ?? today).slice(0, 4));
  const stats = useQuery({
    ...statisticsQuery(session?.user.id, year),
    enabled: finished !== undefined && Boolean(session?.user.id),
    refetchOnMount: "always",
  });
  const next = useQuery({
    ...nextBooksQuery(book.id),
    enabled: finished !== undefined,
  });
  const [chosen, setChosen] = useState<string | null>(null);

  const [saved, setSaved] = useState<Control | null>(null);
  const savedTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const [problem, setProblem] = useState(finished?.refusal ?? null);
  /** One request after the other, so that the last choice is the one kept. */
  const chain = useRef(Promise.resolve());
  const send = (
    control: Control,
    write: () => Promise<unknown>,
    failed: () => void,
  ) => {
    chain.current = chain.current.then(async () => {
      try {
        await write();
        setProblem(null);
        setSaved(control);
        clearTimeout(savedTimer.current);
        savedTimer.current = setTimeout(() => setSaved(null), actionTimes.done);
        void refreshReading(queryClient);
      } catch (error) {
        failed();
        setProblem(
          error instanceof ApiError && error.code === "ends_before_start"
            ? t("reading:refused.endsBeforeStart")
            : errorMessage(error as Error),
        );
      }
    });
  };
  const change = (
    control: Control,
    field: Partial<Read>,
    write: () => Promise<unknown>,
  ) => {
    const before = Object.fromEntries(
      Object.keys(field).map((key) => [key, shown[key as keyof Read]]),
    );
    setChanges((all) => ({ ...all, ...field }));
    send(control, write, () => setChanges((all) => ({ ...all, ...before })));
  };
  const putReview = (review: {
    rating?: number | null;
    note?: string | null;
    format?: ReadFormat | null;
  }) =>
    unwrap(
      api.reading.books[":bookId"].review.$put(
        { param, json: { ...review, readingId } },
        request(),
      ),
    );

  const [note, setNote] = useState(draft ?? read.note ?? "");
  const typed = useRef(note);
  /** What the server has, and what was sent to it last. */
  const stored = useRef(read.note);
  const sent = useRef(read.note);
  const noteTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const keepNote = () => {
    clearTimeout(noteTimer.current);
    const text = typed.current.trim() || null;
    if (text === sent.current) return;
    sent.current = text;
    send(
      "note",
      async () => {
        await putReview({ note: text });
        stored.current = text;
      },
      () => {
        sent.current = stored.current;
      },
    );
  };
  const latest = useRef(keepNote);
  latest.current = keepNote;
  useEffect(() => {
    const onHide = () => latest.current();
    window.addEventListener("pagehide", onHide);
    // One brought back is tried again at once.
    latest.current();
    return () => {
      window.removeEventListener("pagehide", onHide);
      clearTimeout(noteTimer.current);
      clearTimeout(savedTimer.current);
    };
  }, []);

  const close = () => {
    keepNote();
    const text = typed.current;
    void chain.current.then(() => {
      if ((text.trim() || null) === stored.current) return;
      toast({
        message: t("noteNotSaved", { title: book.title }),
        tone: "error",
        actions: [{ label: t("openAgain"), onClick: () => onReopen(text) }],
      });
    });
    onClose();
  };

  const start = async (bookId: string) => {
    try {
      dropClearing(bookId);
      await awaitMoves(bookId);
      await unwrap(
        api.reading.books[":bookId"].$put({
          param: { bookId },
          json: { status: "reading", date: today },
        }),
      );
      await refreshReading(queryClient);
    } catch (error) {
      toast({ message: errorMessage(error as Error), tone: "error" });
    }
  };
  const done = () => {
    const from = cover.current?.firstElementChild;
    const to = [
      ...document.querySelectorAll<HTMLElement>("#main [data-travels]"),
    ].find((element) => element.dataset.travels === book.id);
    if (finished && from && to) fly(from, to);
    if (chosen) void start(chosen);
    close();
  };

  const before = finished?.before;
  const plan = before === undefined ? null : undoFinish(before);
  const [isTakingBack, setTakingBack] = useState(false);
  const notFinished = async () => {
    if (!plan || isTakingBack) return;
    setTakingBack(true);
    keepNote();
    await chain.current;
    try {
      await undo(book.id, plan, readingId);
      onClose();
    } catch (error) {
      setProblem(errorMessage(error as Error));
      setTakingBack(false);
    }
  };

  const day = (value: string) => format.date(fromIsoDate(value));
  const shortDay = (value: string) =>
    value.slice(0, 4) === today.slice(0, 4)
      ? format.dayMonth(fromIsoDate(value))
      : day(value);

  const amount = () => {
    if (!details) return null;
    const since =
      shown.startedOn && shown.startedOn !== shown.endedOn
        ? shortDay(shown.startedOn)
        : null;
    const isHeard =
      shown.format === "audiobook" || (!shown.format && audiobookOnly(details));
    if (isHeard) {
      if (!details.duration) return null;
      const length = format.length(details.duration);
      return since ? t("timeSince", { length, date: since }) : length;
    }
    if (!details.pageCount) return null;
    return since
      ? t("pagesSince", { count: details.pageCount, date: since })
      : t("pages", { count: details.pageCount });
  };

  const dayBefore = new Date(`${today}T12:00:00Z`);
  dayBefore.setUTCDate(dayBefore.getUTCDate() - 1);
  const dayLabel =
    shown.endedOn === null
      ? t("dayUnknown")
      : shown.endedOn === today
        ? t("finishedToday")
        : shown.endedOn === dayBefore.toISOString().slice(0, 10)
          ? t("finishedYesterday")
          : t("finishedOn", { date: shortDay(shown.endedOn) });

  const goal = stats.data?.goal?.books?.target ?? null;
  // A figure from before the finish would be one book short.
  const count =
    finished && stats.data && stats.dataUpdatedAt >= openedAt
      ? momentTexts({
          books: stats.data.booksFinished,
          goal,
          dated: shown.endedOn !== null,
        })
      : null;
  const goalLine =
    count?.goal &&
    (count.goal.kind === "reached"
      ? t("goalReached")
      : count.goal.kind === "over"
        ? t("goalOver", { count: count.goal.books })
        : t("goalLeft", { count: count.goal.books, goal }));

  const formats = !finished
    ? readFormats
    : details
      ? ownedFormats({
          copies: details.copies,
          files: details.files,
          borrowed: borrowedFrom !== null,
        })
      : [];
  const nextTitle = next.data?.find((other) => other.bookId === chosen)?.title;

  const savedLine = (control: Control) => (
    <span role="status" className="flex h-5 items-center gap-1 text-[13px]">
      {saved === control && (
        <>
          <Check aria-hidden size={14} />
          {t("saved")}
        </>
      )}
    </span>
  );
  const tone = toneOf(details?.thumbnailUrl ?? null);

  return (
    <Dialog open onOpenChange={(open) => !open && close()}>
      <DialogContent
        title={finished ? t("title", { title: book.title }) : book.title}
        layout="sheet"
        returnFocus={() =>
          document.getElementById("your-reading-title") ??
          document.getElementById("main")
        }
        className="on-room max-w-[540px] gap-3 text-center text-ink"
        style={{ "--room": roomColor(tone) } as CSSProperties}
      >
        <div className="flex flex-col items-center gap-3">
          {finished && (
            <div ref={cover} className="w-[118px]">
              <BookCover
                id={book.id}
                title={book.title}
                authors={details?.authors ?? []}
                imageUrl={details?.thumbnailUrl ?? null}
                size="grid"
                className="w-full"
              />
            </div>
          )}
          {finished && <p className="text-ink-muted">{amount()}</p>}
          <div className="flex flex-col items-center">
            <StarPicker
              big
              value={shown.rating}
              onChange={(rating) =>
                change("stars", { rating }, () => putReview({ rating }))
              }
            />
            {savedLine("stars")}
          </div>
          {formats.length > 1 && (
            <div className="flex w-full flex-col items-center">
              <span aria-hidden className="mb-1 text-sm">
                {t("reading:format.question")}
              </span>
              <Segmented
                kind="switch"
                label={t("reading:format.question")}
                className="grid w-full auto-cols-fr grid-flow-col bg-white/14"
                itemClassName="px-2"
                selectedClassName="text-(--room)"
                idleClassName="text-white"
                thumbClassName="bg-white"
                items={formats.map((value) => ({
                  value,
                  label: t(`library:format.${value}`),
                }))}
                value={shown.format}
                onChange={(value) => {
                  // An earlier read may be left unsaid.
                  const to = !finished && value === shown.format ? null : value;
                  change("format", { format: to }, () =>
                    putReview({ format: to }),
                  );
                }}
              />
              {savedLine("format")}
            </div>
          )}
          <div className="flex w-full flex-col items-center">
            <textarea
              aria-label={t("note")}
              placeholder={t("note")}
              value={note}
              maxLength={maxReviewNote}
              rows={2}
              onChange={(event) => {
                setNote(event.target.value);
                typed.current = event.target.value;
                clearTimeout(noteTimer.current);
                noteTimer.current = setTimeout(
                  () => latest.current(),
                  noteRest,
                );
              }}
              onBlur={keepNote}
              className="w-full resize-y rounded-xl bg-white/14 px-3.5 py-3 text-base text-white placeholder:text-white/80 focus:bg-white/20"
            />
            {savedLine("note")}
          </div>
          {isCurrent && read.status === "read" ? (
            <div className="flex flex-col items-center">
              <div className="flex flex-wrap justify-center gap-2">
                {!finished && (
                  <DateChip
                    value={shown.startedOn}
                    label={
                      shown.startedOn
                        ? t("reading:book.started", {
                            date: day(shown.startedOn),
                          })
                        : t("reading:book.startedUndated")
                    }
                    max={shown.endedOn ?? today}
                    unknown
                    save={(date) =>
                      change("start", { startedOn: date }, () =>
                        unwrap(
                          api.reading.books[":bookId"]["start-date"].$put(
                            { param, json: { date } },
                            request(),
                          ),
                        ),
                      )
                    }
                  />
                )}
                <DateChip
                  value={shown.endedOn}
                  label={dayLabel}
                  min={shown.startedOn ?? undefined}
                  max={today}
                  unknown
                  save={(date) => {
                    dropClearing(book.id);
                    change("day", { endedOn: date }, () =>
                      unwrap(
                        api.reading.books[":bookId"].finish.$post(
                          {
                            param,
                            json: {
                              date,
                              ifCurrent: { id: readingId, status: "read" },
                            },
                          },
                          request(),
                        ),
                      ),
                    );
                  }}
                />
              </div>
              {savedLine(saved === "start" ? "start" : "day")}
            </div>
          ) : (
            shown.endedOn && (
              <p className="text-ink-muted text-sm">
                {t(
                  read.status === "read"
                    ? "reading:book.finishedOn"
                    : "reading:book.stoppedOn",
                  { date: day(shown.endedOn) },
                )}
              </p>
            )
          )}
          <p className="text-[13px] text-ink-muted">
            {t("reading:review.visible")}
          </p>
          {count && (
            <div className="flex flex-wrap items-center justify-center gap-3">
              <span className="flex items-center gap-1.5 rounded-round bg-amber px-3 py-1 font-semibold text-sm text-black">
                <Target aria-hidden size={15} />
                {t("inYear", { count: count.count, year })}
              </span>
              {goalLine && <span className="text-sm">{goalLine}</span>}
            </div>
          )}
          {finished && next.data && next.data.length > 0 && (
            <div className="w-full">
              <NextBooks
                books={next.data}
                chosen={chosen}
                onChoose={setChosen}
              />
            </div>
          )}
          <FormError>{problem}</FormError>
          <div className="flex w-full flex-wrap gap-2.5">
            {plan && (
              <Button
                variant="glass"
                size="big"
                pending={isTakingBack}
                onClick={() => void notFinished()}
                className="flex-1"
              >
                {t("reading:book.notFinished")}
              </Button>
            )}
            <Button
              size="big"
              onClick={done}
              className="flex-1 bg-white text-(--room) hover:bg-white/90 hover:text-(--room)"
            >
              {nextTitle ? t("doneAndStart", { title: nextTitle }) : t("done")}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
