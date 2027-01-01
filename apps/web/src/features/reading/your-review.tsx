import { fromIsoDate } from "@hootshelf/core";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { FormError } from "../../components/ui/field";
import { api, unwrap } from "../../lib/api";
import { useFormat } from "../../lib/format";
import { useErrorMessage } from "../../lib/use-error-message";
import { useEditRead } from "../finish/finish-provider";
import { EditButton } from "./edit-button";
import { type CurrentReading, refreshReading } from "./queries";
import { StarPicker } from "./stars";

/**
 * Your rating, note, format and dates on a finished book's page: the stars save
 * as they are chosen, the pencil opens the window for all of it.
 */
export function YourReview({
  book,
  current,
}: {
  book: { id: string; title: string };
  current: CurrentReading;
}) {
  const { t } = useTranslation(["reading", "library"]);
  const format = useFormat();
  const errorMessage = useErrorMessage();
  const queryClient = useQueryClient();
  const { edit, opening } = useEditRead();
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
    mutationFn: (rating: number | null) =>
      unwrap(
        api.reading.books[":bookId"].review.$put({
          param: { bookId: book.id },
          json: { rating, readingId: current.id },
        }),
      ),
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
          pending={opening !== undefined}
          onClick={() =>
            edit({
              book: { id: book.id, title: book.title },
              readingId: current.id,
            })
          }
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
