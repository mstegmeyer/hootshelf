import { todayIso } from "@hootshelf/core";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { useToast } from "../../components/ui/toast";
import { api, unwrap } from "../../lib/api";
import { useErrorMessage } from "../../lib/use-error-message";
import { type CurrentReading, refreshReading } from "./queries";
import { type UndoFinish, undoFinish } from "./undo-finish";

type Finish = {
  book: { id: string; title: string };
  /** The current read-through before the click, null for none. */
  before: Pick<CurrentReading, "status"> | null;
};

/**
 * Marks a book as read today, then confirms it with a toast that offers to
 * undo it where that can bring back the status from before.
 */
export function useFinish() {
  const { t } = useTranslation("reading");
  const queryClient = useQueryClient();
  const router = useRouter();
  const toast = useToast();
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
          api.reading.books[":bookId"].$delete({ param }),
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

  return useMutation({
    mutationFn: ({ book }: Finish) =>
      unwrap(
        api.reading.books[":bookId"].finish.$post({
          param: { bookId: book.id },
          json: { date: todayIso() },
        }),
      ),
    onSuccess: (state, { book, before }) => {
      const plan = undoFinish(before);
      const finished = state.current;
      toast({
        message: t("finishedToast.marked", { title: book.title }),
        action:
          plan && finished
            ? {
                label: t("finishedToast.undo"),
                onClick: () => void undo(book.id, plan, finished.id),
              }
            : undefined,
      });
      return refreshReading(queryClient);
    },
  });
}
