import { useSyncExternalStore } from "react";
import { openLoans } from "../../data/people.ts";
import { useLocalData } from "../../use-local-data.ts";
import { useToday } from "../../use-today.ts";
import { clock } from "../shell/clock.ts";
import { closingMs } from "../sync/held.ts";
import { createKeptLoans } from "./kept-loans.ts";

/** Each place that lists open loans keeps those given back there. */
export const keptLoans = {
  /** The list of the People tab. */
  people: createKeptLoans(clock, closingMs),
  /** A person's own page. */
  person: createKeptLoans(clock, closingMs),
  /** The sheet behind the bell on Today. */
  today: createKeptLoans(clock, closingMs),
};

export type CardBox = keyof typeof keptLoans;

export const useKeptLoans = (box: CardBox) =>
  useSyncExternalStore(keptLoans[box].subscribe, keptLoans[box].view);

/** The loans of a box, or of one person in it, those just given back among them. */
export function useOpenLoans(box: CardBox, contactId?: string) {
  const today = useToday();
  const kept = useKeptLoans(box).ids;
  return useLocalData((db) => openLoans(db, today, { contactId, kept }));
}
