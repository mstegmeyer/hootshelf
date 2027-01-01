import { toIsoDate, undoFinish } from "@hootshelf/core";
import { router, usePathname } from "expo-router";
import { finishBook, type RefusalCode } from "../../data/queue.ts";
import { getMyReading } from "../../data/reading.ts";
import { localDb } from "../../local-db.ts";
import { getSession } from "../session/session.ts";
import { showSnackbar } from "../shell/snackbar.tsx";
import { saveChange } from "../sync/save-change.ts";
import { replaceClearing } from "./clear-status.ts";
import { useReadingRefusal } from "./refusal.ts";

type Before = Parameters<typeof undoFinish>[0];

/** Screens that the moment of a finished book takes the place of. */
const replacedByMoment = ["/progress", "/read", "/player"];

/** Opens the moment of a just finished book, with what can take that back. */
export function openMoment({
  bookId,
  readingId,
  before,
  replace,
}: {
  bookId: string;
  readingId: string;
  /** The status before the finish. */
  before: Before;
  replace: boolean;
}) {
  const undo = undoFinish(before);
  const href = {
    pathname: "/finish",
    params: {
      bookId,
      readingId,
      ...(undo && { undo: JSON.stringify(undo) }),
    },
  } as const;
  if (replace) router.replace(href);
  else router.push(href);
}

/**
 * Marks a book as read (today unless `date` is given, with `pageCount` for a
 * book that has none) and opens its moment. Returns why the phone refused the
 * finish, or null, and whether the moment is open: while a clearing of the
 * status is being sent the finish waits for that, and says itself what comes
 * of it.
 */
export function useFinish() {
  const refusalMessage = useReadingRefusal();
  const replaces = replacedByMoment.includes(usePathname());

  const finish = (
    bookId: string,
    before: Before,
    chosen: { date?: string; pageCount?: number },
    replace: boolean,
  ): { refused: RefusalCode | null; opened: boolean } => {
    let readingId = "";
    const refused = saveChange((db, actor) => {
      readingId = finishBook(db, actor, {
        bookId,
        date: chosen.date ?? toIsoDate(new Date()),
        pageCount: chosen.pageCount,
      });
    });
    if (refused) return { refused, opened: false };
    openMoment({ bookId, readingId, before, replace });
    return { refused: null, opened: true };
  };

  return (
    book: { id: string },
    before: Before,
    chosen: { date?: string; pageCount?: number } = {},
  ) => {
    let answer: ReturnType<typeof finish> = { refused: null, opened: false };
    let isLate = false;
    replaceClearing(book.id, "read", () => {
      if (!isLate) {
        answer = finish(book.id, before, chosen, replaces);
        return;
      }
      // Whoever finished the book has its answer, and a sheet is closed.
      const userId = getSession().user?.id ?? "";
      const current = getMyReading(localDb, userId, book.id)?.current ?? null;
      const { refused } = finish(book.id, current, chosen, false);
      if (refused) {
        showSnackbar({ message: refusalMessage(refused), tone: "error" });
      }
    });
    isLate = true;
    return answer;
  };
}
