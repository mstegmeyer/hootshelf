import { actionTimes, toIsoDate, undoFinish } from "@hootshelf/core";
import { useTranslation } from "react-i18next";
import {
  type FinishUndone,
  finishBook,
  type RefusalCode,
  undoFinishBook,
} from "../../data/queue.ts";
import { getMyReading } from "../../data/reading.ts";
import { localDb } from "../../local-db.ts";
import { useErrorMessage } from "../server/call.ts";
import { getSession } from "../session/session.ts";
import { showSnackbar } from "../shell/snackbar.tsx";
import { refresh } from "../sync/refresh.ts";
import { saveChange } from "../sync/save-change.ts";
import { askFormat } from "./ask-format.ts";
import { clearStatus, dropClearing, replaceClearing } from "./clear-status.ts";
import { useReadingRefusal } from "./refusal.ts";

type Before = Parameters<typeof undoFinish>[0];
type Undo = NonNullable<ReturnType<typeof undoFinish>>;

/**
 * Marks a book as read (today unless `date` is given, with `pageCount` for a
 * book that has none), then confirms it in a snackbar that offers to
 * undo it where that can bring back the status from before (`undoFinish`).
 * A read the phone cannot give a format is asked about first, `from` the page
 * or the sheet that finishes. Returns why the phone refused the finish, or
 * null, and whether it asked; while a clearing of the status is being sent the
 * finish waits for that, and says itself what comes of it. `onLeave` is called
 * when undoing cleared the book's only status and so took it out of the library.
 */
export function useFinish({
  from,
  onLeave,
}: {
  from: "page" | "sheet";
  onLeave?: () => void;
}) {
  const { t } = useTranslation("reading");
  const refusalMessage = useReadingRefusal();
  const errorMessage = useErrorMessage();

  const tryUndo = (bookId: string, readingId: string, undo: Undo) => {
    let done = "discarded" as FinishUndone;
    const refused = saveChange((db, actor) => {
      done = undoFinishBook(db, actor, { bookId, readingId, undo });
    });
    return refused ?? done;
  };

  const takeBack = async (bookId: string, readingId: string, undo: Undo) => {
    dropClearing(bookId);
    let outcome = tryUndo(bookId, readingId, undo);
    // The finish may be on its way: once the run is over it is either still
    // waiting, so that it can be forgotten, or on the server.
    if (outcome === "needs-server") {
      await refresh();
      outcome = tryUndo(bookId, readingId, undo);
    }
    if (outcome === "needs-server") {
      // The read-through that the finish made.
      const seen = { id: readingId, status: "read" } as const;
      try {
        if (!(await clearStatus(bookId, seen))) onLeave?.();
      } catch (error) {
        showSnackbar({
          message: errorMessage(error as Error),
          tone: "error",
        });
      }
      refresh();
    } else if (outcome !== "discarded" && outcome !== "queued") {
      showSnackbar({ message: refusalMessage(outcome), tone: "error" });
    }
  };

  const finish = (
    book: { id: string; title: string },
    before: Before,
    chosen: { date?: string; pageCount?: number },
    from: "page" | "sheet",
  ): { refused: RefusalCode | null; asked: boolean } => {
    let readingId = undefined as string | undefined;
    const refused = saveChange((db, actor) => {
      readingId = finishBook(db, actor, {
        bookId: book.id,
        date: chosen.date ?? toIsoDate(new Date()),
        pageCount: chosen.pageCount,
      });
    });
    if (refused) return { refused, asked: false };
    const undo = undoFinish(before);
    const finished = readingId;
    const confirm = () =>
      showSnackbar({
        message: t("finishedToast.marked", { title: book.title }),
        ...(undo &&
          finished && {
            action: {
              label: t("finishedToast.undo"),
              onPress: () => void takeBack(book.id, finished, undo),
            },
            undoMs: actionTimes.undo,
          }),
      });
    const asked =
      finished !== undefined &&
      askFormat({
        bookId: book.id,
        readingId: finished,
        onClose: confirm,
        from,
      });
    if (!asked) confirm();
    return { refused: null, asked };
  };

  return (
    book: { id: string; title: string },
    before: Before,
    chosen: { date?: string; pageCount?: number } = {},
  ) => {
    let answer: ReturnType<typeof finish> = { refused: null, asked: false };
    let isLate = false;
    replaceClearing(book.id, "read", () => {
      if (!isLate) {
        answer = finish(book, before, chosen, from);
        return;
      }
      // Whoever finished the book has its answer, and a sheet is closed.
      const userId = getSession().user?.id ?? "";
      const current = getMyReading(localDb, userId, book.id)?.current ?? null;
      const { refused } = finish(book, current, chosen, "page");
      if (refused) {
        showSnackbar({ message: refusalMessage(refused), tone: "error" });
      }
    });
    isLate = true;
    return answer;
  };
}
