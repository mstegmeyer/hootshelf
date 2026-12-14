import { maxReviewNote } from "@hootshelf/core";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Star } from "lucide-react";
import {
  createContext,
  type FormEvent,
  type ReactNode,
  useCallback,
  useContext,
  useId,
  useState,
} from "react";
import { useTranslation } from "react-i18next";
import { Button } from "../../components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
} from "../../components/ui/dialog";
import { FormError } from "../../components/ui/field";
import { TextareaField } from "../../components/ui/textarea-field";
import { api, unwrap } from "../../lib/api";
import { cn } from "../../lib/cn";
import { useErrorMessage } from "../../lib/use-error-message";
import { type CurrentReading, refreshReading } from "./queries";

type Review = { rating: number | null; note: string | null };

/** The read-through a review belongs to, with what it holds now. */
export type ReviewTarget = Review & {
  bookId: string;
  readingId: string;
  title: string;
};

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

/**
 * Five stars as a radio group: the arrow keys move between them and pick one.
 * Clearing the rating is a button of its own.
 */
export function StarPicker({
  value,
  onChange,
  disabled,
}: {
  value: number | null;
  onChange: (rating: number | null) => void;
  disabled?: boolean;
}) {
  const { t } = useTranslation("reading");
  const name = useId();
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
      <div
        role="radiogroup"
        aria-label={t("review.rating")}
        className="flex gap-0.5"
      >
        {starCounts.map((n) => (
          <label
            key={n}
            className={cn(
              "relative flex size-11 items-center justify-center rounded-lg has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-accent md:size-9",
              disabled ? "cursor-default" : "cursor-pointer",
            )}
          >
            <input
              type="radio"
              name={name}
              value={n}
              checked={value === n}
              disabled={disabled}
              aria-label={t("review.stars", { rating: n })}
              onChange={() => onChange(n)}
              className="absolute inset-0 size-full cursor-[inherit] opacity-0 disabled:cursor-default"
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
      {value !== null && (
        <button
          type="button"
          disabled={disabled}
          onClick={() => onChange(null)}
          className="h-11 cursor-pointer font-semibold text-accent text-sm hover:text-accent-hover disabled:opacity-60 md:h-7 md:text-[13px]"
        >
          {t("review.clearRating")}
        </button>
      )}
    </div>
  );
}

function ReviewForm({
  target,
  onDone,
}: {
  target: ReviewTarget;
  onDone: () => void;
}) {
  const { t } = useTranslation(["reading", "common"]);
  const errorMessage = useErrorMessage();
  const queryClient = useQueryClient();
  const [rating, setRating] = useState(target.rating);
  const [note, setNote] = useState(target.note ?? "");

  const save = useMutation({
    mutationFn: () => {
      const trimmed = note.trim() || null;
      return saveReview(target, {
        ...(rating !== target.rating && { rating }),
        ...(trimmed !== target.note && { note: trimmed }),
      });
    },
    onSuccess: async () => {
      await refreshReading(queryClient);
      onDone();
    },
  });

  const submit = (event: FormEvent) => {
    event.preventDefault();
    save.mutate();
  };

  return (
    <form onSubmit={submit} className="flex flex-col gap-4">
      <StarPicker value={rating} onChange={setRating} />
      <TextareaField
        label={t("review.note")}
        value={note}
        maxLength={maxReviewNote}
        onChange={(event) => setNote(event.target.value)}
      />
      <p className="text-[13px] text-ink-muted leading-[18px]">
        {t("review.visible")}
      </p>
      <FormError>{save.error ? errorMessage(save.error) : undefined}</FormError>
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
 * Opens the dialog for rating a finished book and writing a note. Works from
 * anywhere inside `ReviewProvider`, also from a toast after the page that
 * finished the book has gone. `onClose` runs when the dialog closes, saved
 * or not.
 */
export function useReviewDialog() {
  const open = useContext(ReviewContext);
  if (!open) throw new Error("useReviewDialog needs a ReviewProvider");
  return open;
}

/** Holds the one review dialog. */
export function ReviewProvider({ children }: { children: ReactNode }) {
  const { t } = useTranslation(["reading", "common"]);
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
          <DialogContent
            title={t("review.title", { title: target.title })}
            closeLabel={t("common:form.cancel")}
            layout="sheet"
          >
            <ReviewForm key={target.readingId} target={target} onDone={close} />
          </DialogContent>
        </Dialog>
      )}
    </ReviewContext.Provider>
  );
}

/**
 * Your rating and note on a finished book's page: the stars save as they are
 * chosen, the note opens in the dialog.
 */
export function YourReview({
  book,
  current,
}: {
  book: { id: string; title: string };
  current: CurrentReading;
}) {
  const { t } = useTranslation("reading");
  const errorMessage = useErrorMessage();
  const queryClient = useQueryClient();
  const openReview = useReviewDialog();
  const target = {
    bookId: book.id,
    readingId: current.id,
    title: book.title,
    rating: current.rating,
    note: current.note,
  };

  const rate = useMutation({
    mutationFn: (rating: number | null) => saveReview(target, { rating }),
    onSuccess: () => refreshReading(queryClient),
  });

  return (
    <div className="flex flex-col gap-1">
      <StarPicker
        value={current.rating}
        disabled={rate.isPending}
        onChange={(rating) => rate.mutate(rating)}
      />
      <FormError>{rate.error ? errorMessage(rate.error) : undefined}</FormError>
      {current.note && (
        <p className="whitespace-pre-line text-sm leading-5 [overflow-wrap:anywhere]">
          {current.note}
        </p>
      )}
      <div className="flex flex-wrap items-center justify-between gap-x-3">
        <p className="text-[13px] text-ink-muted leading-5">
          {t("review.visible")}
        </p>
        <button
          type="button"
          onClick={() => openReview(target)}
          className="h-11 cursor-pointer font-semibold text-accent text-sm hover:text-accent-hover md:h-7 md:text-[13px]"
        >
          {current.note ? t("review.editNote") : t("review.addNote")}
        </button>
      </div>
    </div>
  );
}
