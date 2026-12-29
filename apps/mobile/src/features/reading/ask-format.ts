import { router } from "expo-router";
import { formatsToAsk } from "../../data/read-format.ts";
import { localDb } from "../../local-db.ts";
import { getSession } from "../session/session.ts";

// A route takes only strings, so what follows the question waits here.
let afterQuestion: (() => void) | undefined;

/**
 * Opens the question how a just finished book was read; false when there is
 * nothing to ask. From a sheet it takes that sheet's place, so the caller must
 * not close its sheet then. `onClose` runs once the question is gone.
 */
export function askFormat({
  bookId,
  readingId,
  onClose,
  from,
}: {
  bookId: string;
  readingId: string;
  onClose?: () => void;
  from: "page" | "sheet";
}): boolean {
  const userId = getSession().user?.id ?? "";
  if (formatsToAsk(localDb, userId, bookId).length === 0) return false;
  afterQuestion = onClose;
  const href = {
    pathname: "/read-format",
    params: { bookId, readingId },
  } as const;
  if (from === "sheet") router.replace(href);
  else router.push(href);
  return true;
}

export function formatQuestionClosed() {
  const next = afterQuestion;
  afterQuestion = undefined;
  next?.();
}
