// The people list from the local copy, equal to GET /contacts. The rules
// mirror apps/server/src/features/contacts/service.ts.

import { fold } from "@hootshelf/core";
import { eq, max, sql } from "drizzle-orm";
import type { InferResponseType } from "hono/client";
import type { createApi } from "./api.ts";
import { contact, type LocalDb, loan } from "./schema.ts";

type Api = ReturnType<typeof createApi>;
export type ContactItem = InferResponseType<
  Api["contacts"]["$get"],
  200
>["items"][number];

const activeLoans = (direction: "lent" | "borrowed") =>
  sql<number>`count(case when ${loan.direction} = ${direction} and ${loan.endedOn} is null then 1 end)`.mapWith(
    Number,
  );

const compare = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

/**
 * Everyone, by name, with how many active loans they have in each direction
 * and the day of their latest loan.
 * Sorted here because SQLite cannot fold accents; the list is never long.
 */
export function listContacts(db: LocalDb): ContactItem[] {
  return db
    .select({
      id: contact.id,
      name: contact.name,
      lent: activeLoans("lent"),
      borrowed: activeLoans("borrowed"),
      lastLoanOn: max(loan.startedOn),
    })
    .from(contact)
    .leftJoin(loan, eq(loan.contactId, contact.id))
    .groupBy(contact.id)
    .all()
    .sort((a, b) => compare(fold(a.name), fold(b.name)) || compare(a.id, b.id));
}
