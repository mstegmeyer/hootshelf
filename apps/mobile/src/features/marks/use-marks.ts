import { listMarks, type Mark } from "../../data/marks.ts";
import { type MarkDraft, putMark, removeMark } from "../../data/queue.ts";
import { useLocalData } from "../../use-local-data.ts";
import { useSyncState } from "../sync/refresh.ts";
import { saveChange } from "../sync/save-change.ts";

/**
 * The bookmarks and highlights in a book; none of a kind the server does not
 * keep.
 */
export function useMarks(bookId: string): Mark[] {
  const offered = useSyncState();
  const marks = useLocalData((db) => listMarks(db, bookId));
  if (!offered.marks) return [];
  return offered.highlights
    ? marks
    : marks.filter((mark) => mark.kind !== "highlight");
}

/** A mark as the queue takes it, to change its note or bring it back. */
export const draftOf = ({
  id,
  bookId,
  format,
  locator,
  time,
  duration,
  note,
  found,
  kind,
  colour,
  shared,
}: Mark): MarkDraft => ({
  id,
  bookId,
  format,
  locator,
  time,
  duration,
  note,
  found,
  ...(kind === "highlight" && colour && { kind, colour, shared }),
});

/** Sets or changes a bookmark or highlight; returns its id, or null when the phone refused it. */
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

/** A highlight's sheet; `note` puts the cursor in its note. */
export const openHighlight = (id: string, note = false) => ({
  pathname: "/highlight" as const,
  params: { id, ...(note && { note: "1" }) },
});
