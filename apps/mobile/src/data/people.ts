// What the People tab shows, from the local copy: who has a book of the
// household, whose books it has, and the household itself. The phone alone asks
// for it like this; the lists it is made of equal the API's.

import { daysBetween, fold, isOverdue } from "@hootshelf/core";
import { type ContactItem, listContacts } from "./contacts.ts";
import { type LoanItem, listLoans } from "./loans.ts";
import {
  type HouseholdActivityEvent,
  type HouseholdCurrent,
  listHouseholdActivity,
  listHouseholdCurrent,
} from "./reading.ts";
import type { LocalDb } from "./schema.ts";
import { listMembers } from "./statistics.ts";

export type OpenLoan = {
  loan: LoanItem;
  /** 0 when it is not late. */
  daysLate: number;
};

/**
 * What is lent out, the longest late first, and then what is borrowed in the
 * same order. The loans in `kept` stay where they were before they were
 * returned, as late as they were.
 */
export const openLoans = (
  db: LocalDb,
  today: string,
  query: { contactId?: string; kept?: readonly string[] } = {},
): OpenLoan[] =>
  (["lent", "borrowed"] as const)
    .flatMap((list) => listLoans(db, list, { ...query, today }).items)
    .map((loan) => ({
      loan,
      daysLate:
        loan.dueOn && isOverdue({ ...loan, endedOn: null }, today)
          ? daysBetween(loan.dueOn, today)
          : 0,
    }));

export type PersonLoans = {
  person: { id: string; name: string };
  loans: OpenLoan[];
};

/** The loans of each person, whoever is late the longest first. */
export function byPerson(loans: readonly OpenLoan[]): PersonLoans[] {
  const people = new Map<string, PersonLoans>();
  for (const open of loans) {
    const person = open.loan.contact;
    const of = people.get(person.id) ?? { person, loans: [] };
    of.loans.push(open);
    people.set(person.id, of);
  }
  const latest = (of: PersonLoans) =>
    Math.max(...of.loans.map(({ daysLate }) => daysLate));
  return [...people.values()].sort((a, b) => latest(b) - latest(a));
}

/**
 * What came back from one person, or went back to them, without the loans in
 * `kept`: those still have their card, with "Undo".
 */
export const returnedBeside = (
  db: LocalDb,
  contactId: string,
  kept: readonly string[],
): LoanItem[] =>
  listLoans(db, "returned", { contactId }).items.filter(
    ({ id }) => !kept.includes(id),
  );

/** Those who have no book of ours, nor we of theirs, by name. */
export const peopleAtRest = (db: LocalDb): ContactItem[] =>
  listContacts(db).filter(({ lent, borrowed }) => lent + borrowed === 0);

/**
 * The people whose name somebody else has too, as the server compares names. It
 * keeps them apart today, but older data can have two of one name.
 */
export function namesakes(
  people: readonly { id: string; name: string }[],
): Set<string> {
  const byName = new Map<string, string[]>();
  for (const { id, name } of people) {
    const key = fold(name);
    byName.set(key, [...(byName.get(key) ?? []), id]);
  }
  return new Set([...byName.values()].filter((ids) => ids.length > 1).flat());
}

/**
 * A person by id, or by the name they had: the id of somebody whom a loan made
 * offline added is the phone's own until the server has given them another.
 */
export function findPerson(
  db: LocalDb,
  id: string,
  knownName?: string,
): ContactItem | undefined {
  const people = listContacts(db);
  return (
    people.find((person) => person.id === id) ??
    (knownName === undefined
      ? undefined
      : people.find((person) => fold(person.name) === fold(knownName)))
  );
}

/**
 * Everybody in the household but the user, by name, with the book they began
 * last of those they read now, and the last thing they did.
 */
export function houseFaces(
  db: LocalDb,
  userId: string,
): {
  user: { id: string; name: string };
  reading: HouseholdCurrent["items"][number]["book"] | null;
  latest: HouseholdActivityEvent | null;
}[] {
  const others = listMembers(db).items.filter(({ id }) => id !== userId);
  if (others.length === 0) return [];
  const current = listHouseholdCurrent(db, userId).items;
  const activity = listHouseholdActivity(db, userId).items;
  return others.map((user) => ({
    user,
    reading: current.find((item) => item.user.id === user.id)?.book ?? null,
    latest: activity.find((event) => event.user.id === user.id) ?? null,
  }));
}

/**
 * What another member reads now and has finished, the latest first, as the
 * household sees it; null for somebody who is not in it.
 */
export function memberReading(db: LocalDb, userId: string, memberId: string) {
  const user = listMembers(db).items.find(({ id }) => id === memberId);
  if (!user) return null;
  const isTheirs = (item: { user: { id: string } }) =>
    item.user.id === memberId;
  return {
    user,
    reading: listHouseholdCurrent(db, userId)
      .items.filter(isTheirs)
      .map(({ book }) => book),
    finished: listHouseholdActivity(db, userId).items.filter(
      (event) => event.kind === "finished" && isTheirs(event),
    ),
  };
}
