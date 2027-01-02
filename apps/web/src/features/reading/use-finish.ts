import {
  actionTimes,
  type ReadFormat,
  todayIso,
  type UndoFinish,
  undoFinish,
} from "@hootshelf/core";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { useToast } from "../../components/ui/toast";
import { api, unwrap } from "../../lib/api";
import { outlivesPage, whileHere } from "../../lib/page-left";
import { useErrorMessage } from "../../lib/use-error-message";
import { fetchBook } from "../books/queries";
import { useClearStatus, useDropClearing } from "./clear-status";
import { formatsOf, useFormatQuestion } from "./format-question";
import { awaitMoves } from "./open-moves";
import { type CurrentReading, type MyReading, refreshReading } from "./queries";
import { useReviewDialog } from "./review";
import { useSendRemoved } from "./use-logged";

type FinishedBook = { id: string; title: string };
/** The current read-through before the finish, null for none. */
type Before = Pick<CurrentReading, "status"> | null;

/**
 * Confirms a finish with a toast that offers to undo it where that can bring
 * back the status from before. Every way of finishing a book calls it. A read
 * the server could not give a format is asked about first.
 */
export function useConfirmFinished() {
  const { t } = useTranslation("reading");
  const queryClient = useQueryClient();
  const clearStatus = useClearStatus();
  const dropClearing = useDropClearing();
  const toast = useToast();
  const openReview = useReviewDialog();
  const askFormat = useFormatQuestion();
  const errorMessage = useErrorMessage();

  const undo = async (
    bookId: string,
    plan: NonNullable<UndoFinish>,
    finishedId: string,
  ) => {
    dropClearing(bookId);
    try {
      if (plan.kind === "reopen") {
        await unwrap(
          api.reading.books[":bookId"].reopen.$post({
            param: { bookId },
            json: {
              status: plan.status,
              ifCurrent: { id: finishedId, status: "read" },
            },
          }),
        );
      } else {
        await clearStatus(bookId, { id: finishedId, status: "read" });
      }
    } catch (error) {
      toast({ message: errorMessage(error as Error), tone: "error" });
    }
    await refreshReading(queryClient);
  };

  const confirm = (
    book: FinishedBook,
    before: Before,
    finished: MyReading["current"],
    format: ReadFormat | null,
    refusal?: string,
  ) => {
    const plan = undoFinish(before);
    const offer =
      plan && finished
        ? {
            ms: actionTimes.undo,
            onClick: () => void undo(book.id, plan, finished.id),
          }
        : undefined;
    const message = t("finishedToast.marked", { title: book.title });
    toast({
      message: refusal
        ? t("finishedToast.markedOnly", { title: book.title, reason: refusal })
        : message,
      undo: offer,
      actions: finished
        ? [
            {
              label: t("finishedToast.rate"),
              // Every action closes the toast: it comes back with "Undo"
              // when the dialog closes, saved or not.
              onClick: () =>
                openReview(
                  {
                    bookId: book.id,
                    readingId: finished.id,
                    rating: finished.rating,
                    note: finished.note,
                    startedOn: finished.startedOn,
                    endedOn: finished.endedOn,
                    format,
                  },
                  offer ? () => toast({ message, undo: offer }) : undefined,
                ),
            },
          ]
        : undefined,
    });
  };

  return async ({
    book,
    before,
    state,
    refusal,
  }: {
    book: FinishedBook;
    before: Before;
    /** What the finish answered with. */
    state: MyReading;
    /** Why a change that came with the finish was not saved. */
    refusal?: string;
  }) => {
    const { current, borrowedFrom } = state;
    // A book that was read already only had its date changed.
    if (current && current.format === null && before?.status !== "read") {
      // Not through the query cache: the refresh that follows a finish would
      // restart the request with retries, and offline it would wait. The time
      // limit keeps a hanging request from holding back the toast.
      const details = await fetchBook(book.id, AbortSignal.timeout(4000)).catch(
        () => null,
      );
      if (details && formatsOf(details, borrowedFrom).length > 1) {
        askFormat({
          book: details,
          readingId: current.id,
          borrowedFrom,
          onClose: (format) => confirm(book, before, current, format, refusal),
        });
        return;
      }
    }
    confirm(book, before, current, current?.format ?? null, refusal);
  };
}

/** Marks a book as read today and confirms it with `useConfirmFinished`. */
export function useFinish() {
  const queryClient = useQueryClient();
  const confirmFinished = useConfirmFinished();
  const sendRemoved = useSendRemoved();
  const dropClearing = useDropClearing();

  return useMutation({
    mutationFn: async ({ book }: { book: FinishedBook; before: Before }) => {
      dropClearing(book.id);
      await whileHere(awaitMoves(book.id));
      await whileHere(sendRemoved(book.id));
      return unwrap(
        api.reading.books[":bookId"].finish.$post(
          { param: { bookId: book.id }, json: { date: todayIso() } },
          outlivesPage,
        ),
      );
    },
    onSuccess: (state, { book, before }) => {
      void confirmFinished({ book, before, state });
      return refreshReading(queryClient);
    },
  });
}
