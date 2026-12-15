import { eq, max } from "drizzle-orm";
import { ApiError } from "../../api/errors.ts";
import type { DbOrTx } from "../../db/client.ts";
import { reading, readingProgress } from "../../db/schema.ts";

/**
 * Refuses a length (milliseconds) that lies before listening time already
 * logged for the book; no length at all (null) is before any logged time.
 */
export function assertNotBeyondEnd(
  db: Pick<DbOrTx, "select">,
  bookId: string,
  duration: number | null,
) {
  const maxTime = db
    .select({ time: max(readingProgress.time) })
    .from(readingProgress)
    .innerJoin(reading, eq(reading.id, readingProgress.readingId))
    .where(eq(reading.bookId, bookId))
    .get()?.time;
  if (maxTime != null && (duration === null || duration < maxTime)) {
    throw new ApiError(
      400,
      "beyond_end",
      "Progress is already logged beyond that length",
    );
  }
}
