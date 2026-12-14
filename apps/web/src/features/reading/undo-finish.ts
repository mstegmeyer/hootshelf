/** The reading status a book had before it was marked as read. */
type Before = { status: "want" | "reading" | "read" | "abandoned" } | null;

/**
 * How to undo marking a book as read: reopen the read-through with the status
 * it had, or clear the one the finish created. An abandoned read-through
 * cannot come back, since finishing overwrote the day it was stopped.
 */
export type UndoFinish =
  | { kind: "reopen"; status: "want" | "reading" }
  | { kind: "clear" }
  | null;

export function undoFinish(before: Before): UndoFinish {
  if (before === null) return { kind: "clear" };
  if (before.status === "want" || before.status === "reading") {
    return { kind: "reopen", status: before.status };
  }
  return null;
}
