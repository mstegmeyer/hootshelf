import {
  type ReadFormat,
  todayIso,
  type UndoFinish,
  undoFinish,
} from "@hootshelf/core";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { useToast } from "../../components/ui/toast";
import { api, unwrap } from "../../lib/api";
import { useErrorMessage } from "../../lib/use-error-message";
import { fetchBook } from "../books/queries";
import { formatsOf, useFormatQuestion } from "./format-question";
import { type CurrentReading, type MyReading, refreshReading } from "./queries";
import { useReviewDialog } from "./review";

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
  const router = useRouter();
  const toast = useToast();
  const openReview = useReviewDialog();
  const askFormat = useFormatQuestion();
  const errorMessage = useErrorMessage();

  const undo = async (
    bookId: string,
    plan: NonNullable<UndoFinish>,
    finishedId: string,
  ) => {
    const param = { bookId };
    try {
      if (plan.kind === "reopen") {
        await unwrap(
          api.reading.books[":bookId"].reopen.$post({
            param,
            json: {
              status: plan.status,
              ifCurrent: { id: finishedId, status: "read" },
            },
          }),
        );
      } else {
        const { bookKept } = await unwrap(
          api.reading.books[":bookId"].$delete({ param, query: {} }),
        );
        if (
          !bookKept &&
          router.state.location.pathname === `/books/${bookId}`
        ) {
          await router.navigate({ to: "/reading", replace: true });
        }
      }
    } catch (error) {
      toast({ message: errorMessage(error as Error) });
    }
    await refreshReading(queryClient);
  };

  const confirm = (
    book: FinishedBook,
    before: Before,
    finished: MyReading["current"],
    format: ReadFormat | null,
  ) => {
    const plan = undoFinish(before);
    const undoAction = plan &&
      finished && {
        label: t("finishedToast.undo"),
        onClick: () => void undo(book.id, plan, finished.id),
      };
    const message = t("finishedToast.marked", { title: book.title });
    toast({
      message,
      actions: [
        ...(finished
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
                    undoAction
                      ? () => toast({ message, actions: [undoAction] })
                      : undefined,
                  ),
              },
            ]
          : []),
        ...(undoAction ? [undoAction] : []),
      ],
    });
  };

  return async ({
    book,
    before,
    state,
  }: {
    book: FinishedBook;
    before: Before;
    /** What the finish answered with. */
    state: MyReading;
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
          onClose: (format) => confirm(book, before, current, format),
        });
        return;
      }
    }
    confirm(book, before, current, current?.format ?? null);
  };
}

/** Marks a book as read today and confirms it with `useConfirmFinished`. */
export function useFinish() {
  const queryClient = useQueryClient();
  const confirmFinished = useConfirmFinished();

  return useMutation({
    mutationFn: ({ book }: { book: FinishedBook; before: Before }) =>
      unwrap(
        api.reading.books[":bookId"].finish.$post({
          param: { bookId: book.id },
          json: { date: todayIso() },
        }),
      ),
    onSuccess: (state, { book, before }) => {
      void confirmFinished({ book, before, state });
      return refreshReading(queryClient);
    },
  });
}
