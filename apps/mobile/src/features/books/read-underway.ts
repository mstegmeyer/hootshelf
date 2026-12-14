import { positionToOpen } from "../../data/positions.ts";
import { getMyReading } from "../../data/reading.ts";
import { useLocalData } from "../../use-local-data.ts";
import { useSession } from "../session/session.ts";

/**
 * Whether the signed-in person is partway through a book's e-book file: a
 * saved position in the file, or a reading entry that is in progress. Such a
 * file's Read button says "Continue".
 */
export function useReadUnderway(bookId: string, fileId: string): boolean {
  const userId = useSession().user?.id ?? "";
  return useLocalData(
    (db) =>
      positionToOpen(db, fileId) !== null ||
      getMyReading(db, userId, bookId)?.current?.status === "reading",
  );
}
