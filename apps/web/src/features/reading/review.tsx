import {
  dateSteps,
  endsBeforeStart,
  fromIsoDate,
  maxReviewNote,
  type ReadFormat,
  type ReadingDates,
  readFormats,
  todayIso,
} from "@hootshelf/core";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Star } from "lucide-react";
import {
  createContext,
  type FormEvent,
  type ReactNode,
  useCallback,
  useContext,
  useId,
  useRef,
  useState,
} from "react";
import { useTranslation } from "react-i18next";
import { Button } from "../../components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
} from "../../components/ui/dialog";
import { Field, FormError } from "../../components/ui/field";
import { Segmented } from "../../components/ui/segmented";
import { TextareaField } from "../../components/ui/textarea-field";
import { ApiError, api, unwrap } from "../../lib/api";
import { useFormat } from "../../lib/format";
import { useErrorMessage } from "../../lib/use-error-message";
import { EditButton } from "./edit-button";
import { type CurrentReading, refreshReading } from "./queries";

type Review = {
  rating: number | null;
  note: string | null;
  format: ReadFormat | null;
};

/** The read-through a review belongs to, with what it holds now. */
export type ReviewTarget = Review &
  ReadingDates & { bookId: string; readingId: string };

/**
 * Sends only the fields given: the server keeps one left out, so a change
 * never carries back an outdated copy of the other.
 */
const saveReview = (
  target: Pick<ReviewTarget, "bookId" | "readingId">,
  review: Partial<Review>,
) =>
  unwrap(
    api.reading.books[":bookId"].review.$put({
      param: { bookId: target.bookId },
      json: { ...review, readingId: target.readingId },
    }),
  );

const starCounts = [1, 2, 3, 4, 5];

/** A rating shown as five stars, read aloud as "4 of 5 stars". */
export function Stars({
  rating,
  size = 16,
}: {
  rating: number;
  size?: number;
}) {
  const { t } = useTranslation("reading");
  return (
    <span
      role="img"
      aria-label={t("review.stars", { rating })}
      className="inline-flex shrink-0 gap-0.5"
    >
      {starCounts.map((n) => (
        <Star
          key={n}
          aria-hidden
          size={size}
          strokeWidth={1.75}
          className={n <= rating ? "fill-accent text-accent" : "text-control"}
        />
      ))}
    </span>
  );
}

/** Five stars as a radio group: the arrow keys move between them and pick one. */
function StarPicker({
  value,
  onChange,
}: {
  value: number | null;
  onChange: (rating: number) => void;
}) {
  const { t } = useTranslation("reading");
  const name = useId();
  return (
    <div
      role="radiogroup"
      aria-label={t("review.rating")}
      className="flex gap-0.5"
    >
      {starCounts.map((n) => (
        <label
          key={n}
          className="relative flex size-11 cursor-pointer items-center justify-center rounded-lg has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-accent md:size-9"
        >
          <input
            type="radio"
            name={name}
            value={n}
            checked={value === n}
            aria-label={t("review.stars", { rating: n })}
            onChange={() => onChange(n)}
            className="absolute inset-0 size-full cursor-[inherit] opacity-0"
          />
          <Star
            aria-hidden
            size={28}
            strokeWidth={1.75}
            className={
              n <= (value ?? 0) ? "fill-accent text-accent" : "text-control"
            }
          />
        </label>
      ))}
    </div>
  );
}

/** A day up to today, or that the user does not remember it (null). */
function DateOrUnknown({
  label,
  value,
  suggestion,
  onChange,
}: {
  label: string;
  value: string | null;
  /** The day to begin with once the date is known. */
  suggestion: string;
  onChange: (value: string | null) => void;
}) {
  const { t } = useTranslation("reading");
  // Kept while the date is unknown, so that unticking brings it back.
  const [chosen, setChosen] = useState(value);
  return (
    <div className="flex min-w-0 flex-[1_1_180px] flex-col gap-2">
      <Field
        label={label}
        type="date"
        required={value !== null}
        max={todayIso()}
        disabled={value === null}
        value={value ?? ""}
        onChange={(event) => onChange(event.target.value)}
      />
      <label className="flex min-h-6 items-center gap-2.5 text-sm">
        <input
          type="checkbox"
          aria-label={`${label}: ${t("review.dateUnknown")}`}
          checked={value === null}
          onChange={(event) => {
            if (event.target.checked) setChosen(value);
            onChange(event.target.checked ? null : chosen || suggestion);
          }}
          className="size-4 accent-accent"
        />
        {t("review.dateUnknown")}
      </label>
    </div>
  );
}

/**
 * Sends only what differs from what is saved: the dates in the order the
 * server accepts, then the rating, the note and the format. Saving again after
 * an error sends the rest.
 */
function ReviewForm({
  target,
  onDone,
}: {
  target: ReviewTarget;
  onDone: () => void;
}) {
  const { t } = useTranslation(["reading", "common", "library"]);
  const errorMessage = useErrorMessage();
  const queryClient = useQueryClient();
  const [rating, setRating] = useState(target.rating);
  const [note, setNote] = useState(target.note ?? "");
  const [readAs, setReadAs] = useState(target.format);
  const [startedOn, setStartedOn] = useState(target.startedOn);
  const [endedOn, setEndedOn] = useState(target.endedOn);
  const saved = useRef<ReadingDates>(target);
  const outOfOrder = endsBeforeStart(startedOn, endedOn);

  const save = useMutation({
    mutationFn: async () => {
      const param = { bookId: target.bookId };
      const book = api.reading.books[":bookId"];
      for (const step of dateSteps(saved.current, { startedOn, endedOn })) {
        if (step === "start") {
          const json = { date: startedOn };
          await unwrap(book["start-date"].$put({ param, json }));
          saved.current = { ...saved.current, startedOn };
        } else {
          await unwrap(book.finish.$post({ param, json: { date: endedOn } }));
          saved.current = { ...saved.current, endedOn };
        }
      }
      const trimmed = note.trim() || null;
      const review = {
        ...(rating !== target.rating && { rating }),
        ...(trimmed !== target.note && { note: trimmed }),
        ...(readAs !== target.format && { format: readAs }),
      };
      if (Object.keys(review).length > 0) await saveReview(target, review);
    },
    onSuccess: onDone,
    // Also after an error: a step before it may have been saved.
    onSettled: () => refreshReading(queryClient),
  });
  const failure = () => {
    if (!save.error) return undefined;
    return save.error instanceof ApiError &&
      save.error.code === "ends_before_start"
      ? t("refused.endsBeforeStart")
      : errorMessage(save.error);
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!outOfOrder) save.mutate();
  };

  return (
    <form onSubmit={submit} className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <StarPicker value={rating} onChange={setRating} />
        {rating !== null && (
          <button
            type="button"
            onClick={() => setRating(null)}
            className="h-11 cursor-pointer font-semibold text-accent text-sm hover:text-accent-hover md:h-7 md:text-[13px]"
          >
            {t("review.clearRating")}
          </button>
        )}
      </div>
      <TextareaField
        label={t("review.note")}
        value={note}
        maxLength={maxReviewNote}
        onChange={(event) => setNote(event.target.value)}
      />
      <div className="flex flex-col gap-1.5">
        <span aria-hidden className="font-semibold text-[13px] leading-[18px]">
          {t("format.readAs")}
        </span>
        <Segmented
          kind="switch"
          label={t("format.readAs")}
          className="grid grid-cols-3 md:rounded-[9px]"
          itemClassName="flex h-11 items-center justify-center text-[13px] leading-4 md:h-8 md:rounded-md"
          items={readFormats.map((value) => ({
            value,
            label: t(`library:format.${value}`),
          }))}
          value={readAs}
          onChange={(value) => setReadAs(value === readAs ? null : value)}
        />
      </div>
      <div className="flex flex-wrap gap-4">
        <DateOrUnknown
          label={t("startDate.date")}
          value={startedOn}
          suggestion={endedOn || todayIso()}
          onChange={setStartedOn}
        />
        <DateOrUnknown
          label={t("finishDate.date")}
          value={endedOn}
          suggestion={todayIso()}
          onChange={setEndedOn}
        />
      </div>
      <p className="text-[13px] text-ink-muted leading-[18px]">
        {t("review.visible")}
      </p>
      <FormError>
        {outOfOrder ? t("refused.endsBeforeStart") : failure()}
      </FormError>
      <DialogFooter>
        <Button type="submit" disabled={save.isPending}>
          {t("common:form.save")}
        </Button>
      </DialogFooter>
    </form>
  );
}

type OpenReview = (target: ReviewTarget, onClose?: () => void) => void;

const ReviewContext = createContext<OpenReview | null>(null);

/**
 * Opens the dialog for the rating, note, format and dates of a finished book.
 * Works from anywhere inside `ReviewProvider`, also from a toast after the page
 * that finished the book has gone. `onClose` runs when the dialog closes, saved
 * or not.
 */
export function useReviewDialog() {
  const open = useContext(ReviewContext);
  if (!open) throw new Error("useReviewDialog needs a ReviewProvider");
  return open;
}

/** Holds the one review dialog. */
export function ReviewProvider({ children }: { children: ReactNode }) {
  const { t } = useTranslation("reading");
  const [shown, setShown] = useState<{
    target: ReviewTarget;
    onClose?: () => void;
  } | null>(null);
  const open = useCallback<OpenReview>(
    (target, onClose) => setShown({ target, onClose }),
    [],
  );
  const close = () => {
    setShown(null);
    shown?.onClose?.();
  };
  const target = shown?.target;

  return (
    <ReviewContext.Provider value={open}>
      {children}
      {target && (
        <Dialog open onOpenChange={(next) => !next && close()}>
          <DialogContent title={t("review.title")} layout="sheet">
            <ReviewForm key={target.readingId} target={target} onDone={close} />
          </DialogContent>
        </Dialog>
      )}
    </ReviewContext.Provider>
  );
}

/**
 * Your rating, note, format and dates on a finished book's page: the stars save
 * as they are chosen, the pencil opens the dialog for all of it.
 */
export function YourReview({
  bookId,
  current,
}: {
  bookId: string;
  current: CurrentReading;
}) {
  const { t } = useTranslation(["reading", "library"]);
  const format = useFormat();
  const errorMessage = useErrorMessage();
  const queryClient = useQueryClient();
  const openReview = useReviewDialog();
  const target = {
    bookId,
    readingId: current.id,
    rating: current.rating,
    note: current.note,
    startedOn: current.startedOn,
    endedOn: current.endedOn,
    format: current.format,
  };
  const day = (value: string) => format.date(fromIsoDate(value));
  const dates = () => {
    const { startedOn, endedOn } = current;
    if (startedOn && endedOn && startedOn !== endedOn) {
      return `${day(startedOn)} – ${day(endedOn)}`;
    }
    if (endedOn) return t("book.finishedOn", { date: day(endedOn) });
    if (startedOn) {
      return t("book.startedEndUnknown", { date: day(startedOn) });
    }
    return t("book.finishedUndated");
  };

  const rate = useMutation({
    // One after another, so that the last choice is the one that stays.
    scope: { id: `rating-${current.id}` },
    mutationFn: (rating: number) => saveReview(target, { rating }),
    onSuccess: () => refreshReading(queryClient),
  });

  return (
    <div className="flex flex-col gap-1">
      <div className="flex items-center justify-between gap-3">
        <StarPicker
          value={rate.isPending ? rate.variables : current.rating}
          onChange={(rating) => rate.mutate(rating)}
        />
        <EditButton
          label={t("review.title")}
          onClick={() => openReview(target)}
        />
      </div>
      <FormError>{rate.error ? errorMessage(rate.error) : undefined}</FormError>
      {current.note && (
        <p className="whitespace-pre-line text-sm leading-5 [overflow-wrap:anywhere]">
          {current.note}
        </p>
      )}
      <p className="text-[13px] text-ink-muted leading-5">
        {current.format && `${t(`library:format.${current.format}`)} · `}
        {dates()}
      </p>
      <p className="text-[13px] text-ink-muted leading-5">
        {t("review.visible")}
      </p>
    </div>
  );
}
