import { listMarks, type Mark } from "../../data/marks.ts";
import { type MarkDraft, putMark, removeMark } from "../../data/queue.ts";
import { useLocalData } from "../../use-local-data.ts";
import { useSyncState } from "../sync/refresh.ts";
import { saveChange } from "../sync/save-change.ts";

/** The bookmarks in a book; none with a server that keeps none. */
export function useMarks(bookId: string): Mark[] {
  const offered = useSyncState().marks;
  const marks = useLocalData((db) => listMarks(db, bookId));
  return offered ? marks : [];
}

/** A bookmark as the queue takes it, to change its note or bring it back. */
export const draftOf = ({
  id,
  bookId,
  format,
  locator,
  time,
  duration,
  note,
  found,
}: Mark): MarkDraft => ({
  id,
  bookId,
  format,
  locator,
  time,
  duration,
  note,
  found,
});

/** Sets or changes a bookmark; returns its id, or null when the phone refused it. */
export function saveMark(draft: MarkDraft) {
  let id = "";
  const refused = saveChange((db, actor) => {
    id = putMark(db, actor, draft);
  });
  return refused ? null : id;
}

export function deleteMark(id: string) {
  saveChange((db, actor) => removeMark(db, actor, { id }));
}

export const editNote = (id: string) => ({
  pathname: "/mark-note" as const,
  params: { id },
});
