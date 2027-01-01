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
      await clearStatus(bookId, { id: readingId, status: "read" });
    } finally {
      refresh();
    }
    return null;
  }
  return outcome === "discarded" || outcome === "queued" ? null : outcome;
}
