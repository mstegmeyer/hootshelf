import { actionTimes } from "@hootshelf/core";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { useToast } from "../../components/ui/toast";
import { api, unwrap } from "../../lib/api";
import { useErrorMessage } from "../../lib/use-error-message";
import type { BookDetail } from "../books/queries";
import { type CurrentReading, refreshReading } from "./queries";

/** Puts a finished book back to Reading, with Undo. */
export function useReopen(book: BookDetail, current: CurrentReading | null) {
  const { t } = useTranslation("reading");
  const queryClient = useQueryClient();
  const toast = useToast();
  const errorMessage = useErrorMessage();
  const param = { bookId: book.id };
  const failed = (error: Error) =>
    toast({ message: errorMessage(error), tone: "error" });

  const finishAgain = async (current: CurrentReading) => {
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
    mutationFn: ({ id }: CurrentReading) =>
      unwrap(
        api.reading.books[":bookId"].reopen.$post({
          param,
          json: {
            status: "reading",
            ifCurrent: { id, status: "read" },
          },
        }),
      ),
    onSuccess: (_, current) => {
      toast({
        message: t("book.notFinishedDone"),
        undo: {
          ms: actionTimes.undo,
          onClick: () => void finishAgain(current),
        },
      });
      return refreshReading(queryClient);
    },
    onError: failed,
  });
  return () => {
    if (current && !reopen.isPending) reopen.mutate(current);
  };
}
