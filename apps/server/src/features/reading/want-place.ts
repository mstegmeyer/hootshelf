import { type Beside, placeWanted } from "@hootshelf/core";
import { and, desc, eq, sql } from "drizzle-orm";
import { ApiError } from "../../api/errors.ts";
import type { Db } from "../../db/client.ts";
import { reading } from "../../db/schema.ts";
import { findBook } from "../books/find.ts";

/** The moment a wanted book stands at; the latest is on top of the list. */
export const wantedAt = sql<number>`coalesce(${reading.wantOrder}, ${reading.createdAt})`;

/** Puts a book the user wants to read beside another one of their list. */
export function setWantPlace(
  db: Db,
  userId: string,
  bookId: string,
  beside: Beside,
) {
  db.transaction((tx) => {
    findBook(tx, bookId);
    const wanted = tx
      .select({ id: reading.id, bookId: reading.bookId, order: wantedAt })
      .from(reading)
      .where(and(eq(reading.userId, userId), eq(reading.status, "want")))
      .orderBy(desc(wantedAt), desc(reading.id))
      .all();
    const placed = placeWanted(wanted, bookId, beside);
    if (!placed) {
      throw new ApiError(
        409,
        "not_wanted",
        "Both books have to be on your list of books to read",
      );
    }
    for (const { id, order } of placed) {
      tx.update(reading)
        .set({ wantOrder: order })
        .where(eq(reading.id, id))
        .run();
    }
  });
}
