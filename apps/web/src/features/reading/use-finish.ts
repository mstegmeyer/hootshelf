import { actionTimes, todayIso, undoFinish } from "@hootshelf/core";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { useToast } from "../../components/ui/toast";
import { api, unwrap } from "../../lib/api";
import { outlivesPage, whileHere } from "../../lib/page-left";
import { useErrorMessage } from "../../lib/use-error-message";
import type { Before } from "../finish/finish-moment";
import { useFinishMoment } from "../finish/finish-provider";
import { useDropClearing } from "./clear-status";
import { awaitMoves } from "./open-moves";
import { type MyReading, refreshReading } from "./queries";
import { useUndoFinish } from "./undo-finish";
import { useSendRemoved } from "./use-logged";

type FinishedBook = { id: string; title: string };

const openDialogs = () => [
  ...document.querySelectorAll('[role="dialog"]:not([data-leaving])'),
];

/** Where the user is when they finish a book. */
export function pageNow() {
  return { path: location.pathname, dialogs: openDialogs() };
}

type Page = ReturnType<typeof pageNow>;

/** Whether nothing was opened over, or instead of, what was there at the press. */
const isStill = (at: Page) =>
  location.pathname === at.path &&
  openDialogs().every((dialog) => at.dialogs.includes(dialog));

/**
 * Opens the window of a finished book. Every way of finishing calls it. An
 * answer that comes after the user has gone on says so in a message instead,
 * from which the window can still be opened.
 */
export function useConfirmFinished() {
  const { t } = useTranslation("reading");
  const toast = useToast();
  const moments = useFinishMoment();
  const undo = useUndoFinish();
  const errorMessage = useErrorMessage();

  return ({
    book,
    before,
    state,
    refusal,
    at,
  }: {
    book: FinishedBook;
    /** Left out when it is not known. */
    before?: Before;
    /** What the finish answered with. */
    state: MyReading;
    /** Why a change that came with the finish was not saved. */
    refusal?: string;
    at: Page;
  }) => {
    const { current, borrowedFrom } = state;
    if (!current) return;
    const open = () =>
      moments.open({
        book: { id: book.id, title: book.title },
        readingId: current.id,
        finished: { before, read: current, borrowedFrom, refusal },
      });
    if (isStill(at)) return open();
    const plan = before === undefined ? null : undoFinish(before);
    toast({
      message: refusal
        ? t("finishedToast.markedOnly", { title: book.title, reason: refusal })
        : t("finishedToast.marked", { title: book.title }),
      undo: plan
        ? {
            ms: actionTimes.undo,
            onClick: () =>
              void undo(book.id, plan, current.id).catch((error: Error) =>
                toast({ message: errorMessage(error), tone: "error" }),
              ),
          }
        : undefined,
      actions: [{ label: t("finishedToast.rate"), onClick: open }],
    });
  };
}

/** Marks a book as read today and opens its window. */
export function useFinish() {
  const queryClient = useQueryClient();
  const confirmFinished = useConfirmFinished();
  const sendRemoved = useSendRemoved();
  const dropClearing = useDropClearing();

  return useMutation({
    onMutate: pageNow,
    mutationFn: async ({ book }: { book: FinishedBook; before?: Before }) => {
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
    onSuccess: (state, { book, before }, at) => {
      confirmFinished({ book, before, state, at });
      return refreshReading(queryClient);
    },
  });
}
