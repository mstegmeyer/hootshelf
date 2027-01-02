import type { undoFinish } from "@hootshelf/core";
import {
  type FinishUndone,
  type RefusalCode,
  undoFinishBook,
} from "../../data/queue.ts";
import { refresh } from "../sync/refresh.ts";
import { saveChange } from "../sync/save-change.ts";
import { clearStatus, dropClearing } from "./clear-status.ts";

type Undo = NonNullable<ReturnType<typeof undoFinish>>;

/** Books that taking a finish back removed from the library. */
const gone = new Set<string>();

/** Whether the book's page has to be left, asked once. */
export const takeGone = (bookId: string) => gone.delete(bookId);

/**
 * Takes a finish back. Returns why the phone refused that, or null; throws
 * what the server answered where only it can.
 */
export async function takeBack(
  bookId: string,
  readingId: string,
  undo: Undo,
): Promise<RefusalCode | null> {
  const tryUndo = () => {
    let done = "discarded" as FinishUndone;
    const refused = saveChange((db, actor) => {
      done = undoFinishBook(db, actor, { bookId, readingId, undo });
    });
    return refused ?? done;
  };
  dropClearing(bookId);
  let outcome = tryUndo();
  // The finish may be on its way: once the run is over it is either still
  // waiting, so that it can be forgotten, or on the server.
  if (outcome === "needs-server") {
    await refresh();
    outcome = tryUndo();
  }
  if (outcome === "needs-server") {
    // The read-through that the finish made.
    try {
      const seen = { id: readingId, status: "read" } as const;
      if (!(await clearStatus(bookId, seen))) gone.add(bookId);
    } finally {
      refresh();
    }
    return null;
  }
  return outcome === "discarded" || outcome === "queued" ? null : outcome;
}
