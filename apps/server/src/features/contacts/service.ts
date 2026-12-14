import { fold } from "@hootshelf/core";
import { eq, sql } from "drizzle-orm";
import { ApiError } from "../../api/errors.ts";
import { countRows, type Db } from "../../db/client.ts";
import { contact, loan, type loanDirections } from "../../db/schema.ts";

/** An existing person by id, or a new one by name. */
export type ContactInput = { id: string } | { name: string };

const notFound = () => new ApiError(404, "not_found", "Person not found");

const activeLoans = (direction: (typeof loanDirections)[number]) =>
  sql<number>`count(case when ${loan.direction} = ${direction} and ${loan.endedOn} is null then 1 end)`.mapWith(
    Number,
  );

const compare = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

/**
 * Everyone, by name, with how many active loans they have in each direction.
 * Sorted here because SQLite cannot fold accents; the list is never long.
 */
export function listContacts(db: Db) {
  const rows = db
    .select({
      id: contact.id,
      name: contact.name,
      lent: activeLoans("lent"),
      borrowed: activeLoans("borrowed"),
    })
    .from(contact)
    .leftJoin(loan, eq(loan.contactId, contact.id))
    .groupBy(contact.id)
    .all();
  return rows.sort(
    (a, b) => compare(fold(a.name), fold(b.name)) || compare(a.id, b.id),
  );
}

function assertExists(db: Db, id: string) {
  const found = db
    .select({ id: contact.id })
    .from(contact)
    .where(eq(contact.id, id))
    .get();
  if (!found) throw notFound();
}

function getContact(db: Db, id: string) {
  const found = db
    .select({
      id: contact.id,
      name: contact.name,
      lent: activeLoans("lent"),
      borrowed: activeLoans("borrowed"),
    })
    .from(contact)
    .leftJoin(loan, eq(loan.contactId, contact.id))
    .where(eq(contact.id, id))
    .groupBy(contact.id)
    .get();
  if (!found) throw notFound();
  return found;
}

/**
 * The person who has this name, ignoring case and accents, as lending to a
 * name finds them. Compared here because SQLite cannot fold accents.
 */
export function contactNamed(db: Pick<Db, "select">, name: string) {
  const folded = fold(name);
  return db
    .select({ id: contact.id, name: contact.name })
    .from(contact)
    .all()
    .find((c) => fold(c.name) === folded);
}

function assertNameFree(db: Db, name: string, id?: string) {
  const named = contactNamed(db, name);
  if (named && named.id !== id) {
    throw new ApiError(409, "contact_exists", "Someone with this name exists");
  }
}

export function createContact(db: Db, name: string) {
  assertNameFree(db, name);
  const created = db.insert(contact).values({ name }).returning().get();
  return { id: created.id, name: created.name, lent: 0, borrowed: 0 };
}

export function renameContact(db: Db, id: string, name: string) {
  assertExists(db, id);
  assertNameFree(db, name, id);
  db.update(contact).set({ name }).where(eq(contact.id, id)).run();
  return getContact(db, id);
}

/** Deletes a person unless a loan, active or finished, refers to them. */
export function deleteContact(db: Db, id: string) {
  assertExists(db, id);
  if (countRows(db, loan, eq(loan.contactId, id))) {
    throw new ApiError(
      409,
      "contact_has_loans",
      "The person still has loans and cannot be deleted",
    );
  }
  db.delete(contact).where(eq(contact.id, id)).run();
}

/** Throws unless the referenced person exists; a new name is always valid. */
export function assertContact(db: Pick<Db, "select">, input: ContactInput) {
  if ("name" in input) return;
  const found = db
    .select({ id: contact.id })
    .from(contact)
    .where(eq(contact.id, input.id))
    .get();
  if (!found) throw new ApiError(400, "bad_request", "Unknown person");
}
