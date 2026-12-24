import { eq, inArray } from "drizzle-orm";
import { ApiError } from "../../api/errors.ts";
import type { Clock } from "../../clock.ts";
import type { Db } from "../../db/client.ts";
import { wishMark } from "../../db/schema.ts";

/**
 * Who is looking: a signed-in member, the holder of marks made in their
 * browser, or neither. Never the wisher, whose answers must not come here.
 */
export type Marker = { memberId: string | null; markIds: string[] };

export type MarkState = "taken" | "mine" | null;

type Mark = { markId: string; memberId: string | null };

const isTheirs = (mark: Mark, { memberId, markIds }: Marker) =>
  markIds.includes(mark.markId) ||
  (memberId !== null && mark.memberId === memberId);

const takenByAnother = () =>
  new ApiError(409, "already_taken", "Somebody else marked this book");

const findMark = (db: Db, wishId: string) =>
  db.select().from(wishMark).where(eq(wishMark.readingId, wishId)).get();

/** What `marker` sees of each of the wishes. */
export function markStates(db: Db, wishIds: string[], marker: Marker) {
  const marks = new Map(
    db
      .select()
      .from(wishMark)
      .where(inArray(wishMark.readingId, wishIds))
      .all()
      .map((mark) => [mark.readingId, mark]),
  );
  return (wishId: string): MarkState => {
    const mark = marks.get(wishId);
    if (!mark) return null;
    return isTheirs(mark, marker) ? "mine" : "taken";
  };
}

/** Takes a free wish. Sending the same mark again changes nothing. */
export function putMark(
  db: Db,
  clock: Clock,
  wishId: string,
  markId: string,
  memberId: string | null,
) {
  db.transaction(() => {
    const mark = findMark(db, wishId);
    if (mark) {
      if (isTheirs(mark, { memberId, markIds: [markId] })) return;
      throw takenByAnother();
    }
    db.insert(wishMark)
      .values({
        readingId: wishId,
        markId,
        memberId,
        createdAt: clock.now(),
      })
      .run();
  });
}

/**
 * Frees a wish. With `onlyOf`, an undo: refused when the mark there is by now
 * is not theirs.
 */
export function removeMark(db: Db, wishId: string, onlyOf?: Marker) {
  db.transaction(() => {
    const mark = findMark(db, wishId);
    if (!mark) return;
    if (onlyOf && !isTheirs(mark, onlyOf)) throw takenByAnother();
    db.delete(wishMark).where(eq(wishMark.readingId, wishId)).run();
  });
}
