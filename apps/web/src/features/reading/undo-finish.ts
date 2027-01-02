import type { UndoFinish } from "@hootshelf/core";
import { useQueryClient } from "@tanstack/react-query";
import { api, unwrap } from "../../lib/api";
import { useClearStatus, useDropClearing } from "./clear-status";
import { refreshReading } from "./queries";

/** Takes back the finish of one read-through, as `undoFinish` says. */
export function useUndoFinish() {
  const queryClient = useQueryClient();
  const clearStatus = useClearStatus();
  const dropClearing = useDropClearing();

  return async (
    bookId: string,
    plan: NonNullable<UndoFinish>,
    finishedId: string,
  ) => {
    dropClearing(bookId);
    const finished = { id: finishedId, status: "read" as const };
    try {
      if (plan.kind === "reopen") {
        await unwrap(
          api.reading.books[":bookId"].reopen.$post({
            param: { bookId },
            json: { status: plan.status, ifCurrent: finished },
          }),
        );
      } else {
        await clearStatus(bookId, finished);
      }
    } finally {
      await refreshReading(queryClient);
    }
  };
}
