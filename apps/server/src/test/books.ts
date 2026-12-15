import { type Clock, systemClock } from "../clock.ts";
import type { Db } from "../db/client.ts";
import { user } from "../db/schema.ts";
import { type BookInput, createBook } from "../features/books/service.ts";

/**
 * A book with no first ownership, which `POST /books` refuses: for tests that
 * give it a file or a loan straight in the database.
 */
export function bareBook(db: Db, input: BookInput, clock: Clock = systemClock) {
  const admin = db.select({ id: user.id }).from(user).get();
  if (!admin) throw new Error("Set up the admin first");
  return createBook(db, admin.id, input, clock);
}
