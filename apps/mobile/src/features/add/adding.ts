import { fold, whereItStands } from "@hootshelf/core";
import { and, desc, eq, isNull } from "drizzle-orm";
import { getBook } from "../../data/library.ts";
import { contact, type LocalDb, loan, reading } from "../../data/schema.ts";
import type { BookMatch } from "../books/add-book-flow.ts";

// What is being added and what has been, kept outside the card: a card can be
// closed while its book is still on the way, and opened again.

type Looked = { isbn13: string | null; title: string; authors: string[] };

export const bookKey = ({ isbn13, title, authors }: Looked) =>
  isbn13 ?? fold([title, ...authors].join("\n"));

const sending = new Map<string, Promise<{ bookId: string }>>();
const made = new Map<string, { bookId: string; count: number }>();
const listeners = new Set<() => void>();
let count = 0;

const changed = () => {
  for (const listener of listeners) listener();
};

export function subscribeAdding(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export const isAdding = (key: string) => sending.has(key);

/** How many adds have reached the server. */
export const addedCount = () => count;

/** The books added after the first `since`. */
export const madeSince = (since: number) =>
  [...made.values()]
    .filter((entry) => entry.count > since)
    .map(({ bookId }) => bookId);

export function forgetAdding() {
  sending.clear();
  made.clear();
  changed();
}

/**
 * Sends the book, unless it is on the way already. It stays that until `copied`
 * says that the phone's copy has it.
 */
export function addOnce<T extends { bookId: string }>(
  key: string,
  send: () => Promise<T>,
  copied: () => Promise<unknown>,
  /** The book's key, where `key` is of something that goes with it. */
  book = key,
): Promise<T> {
  const underWay = sending.get(key);
  if (underWay) return underWay as Promise<T>;
  const sent = send();
  const keys = [key, ...(sending.has(book) ? [] : [book])];
  for (const taken of keys) sending.set(taken, sent);
  const free = () => {
    const ours = keys.filter((taken) => sending.get(taken) === sent);
    for (const taken of ours) sending.delete(taken);
    if (ours.length > 0) changed();
  };
  sent.then(({ bookId }) => {
    count += 1;
    made.set(book, { bookId, count });
    changed();
    copied().then(free, free);
  }, free);
  changed();
  return sent;
}

const free = (key: string) =>
  new Promise<void>((resolve) => {
    if (!sending.has(key)) return resolve();
    const stop = subscribeAdding(() => {
      if (sending.has(key)) return;
      stop();
      resolve();
    });
  });

/**
 * As `addOnce` for a book with a file, which is sent even while the book is on
 * its way without it: once that is there, `send` is told of it, so that the
 * file goes to it and no second book is made.
 */
export function addFileOnce<T extends { bookId: string }>(
  db: LocalDb,
  userId: string,
  looked: Looked,
  fileId: string,
  send: (made?: BookMatch) => Promise<T>,
  copied: () => Promise<unknown>,
): Promise<T> {
  const key = bookKey(looked);
  const underWay = sending.has(key);
  return addOnce(
    `${key}\nfile:${fileId}`,
    async () => {
      if (!underWay) return send(undefined);
      await free(key);
      return send(withMade(db, userId, { ...looked, matches: [] }).matches[0]);
    },
    copied,
    key,
  );
}

/**
 * The found book with what has been added of it meanwhile, as the phone's copy
 * has it: what a lookup said before is out of date.
 */
export function withMade<C extends Looked & { matches: BookMatch[] }>(
  db: LocalDb,
  userId: string,
  found: C,
): C {
  const key = bookKey(found);
  const entry = made.get(key);
  if (!entry || sending.has(key)) return found;
  const others = found.matches.filter(({ book }) => book.id !== entry.bookId);
  const book = getBook(db, entry.bookId, userId);
  if (!book) return { ...found, matches: others };
  const borrowed = db
    .select({
      id: loan.id,
      contactName: contact.name,
      startedOn: loan.startedOn,
    })
    .from(loan)
    .innerJoin(contact, eq(contact.id, loan.contactId))
    .where(
      and(
        eq(loan.bookId, book.id),
        eq(loan.direction, "borrowed"),
        isNull(loan.endedOn),
      ),
    )
    .get();
  const read = db
    .select({ id: reading.id, status: reading.status })
    .from(reading)
    .where(and(eq(reading.userId, userId), eq(reading.bookId, book.id)))
    .orderBy(desc(reading.createdAt), desc(reading.id))
    .get();
  const { id, title, authors, isbns, coverUrl, thumbnailUrl } = book;
  const match: BookMatch = {
    book: { id, title, authors, isbns, coverUrl, thumbnailUrl },
    // The one the person said it is, whatever its title: nothing to choose.
    reason: "isbn",
    copies: book.copies,
    files: book.files.map(({ id, format }) => ({ id, format })),
    borrowed: borrowed ?? null,
    reading: read ?? null,
  };
  return { ...found, matches: [match, ...others] };
}

/**
 * The books a scanned one may be, with those a shelf check still misses first:
 * `same` are the ones it may stand in for.
 */
export function sameFirst<M extends { book: { id: string } }>(
  choices: M[],
  matches: M[],
  missing: string[],
) {
  const same = matches.filter(({ book }) => missing.includes(book.id));
  return {
    same,
    choices: [...same, ...choices.filter((match) => !same.includes(match))],
  };
}

type Held = Parameters<typeof whereItStands>[0];

/** What the card says of where the household has it, or null. */
export const cardStanding = (
  chosen: string | null | undefined,
  match: Held[number] | null,
  certain: Held,
) => (chosen === null ? null : whereItStands(match ? [match] : certain));
