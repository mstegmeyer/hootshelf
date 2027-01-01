import { useSyncExternalStore } from "react";
import { openLoans } from "../../data/people.ts";
import { useLocalData } from "../../use-local-data.ts";
import { useToday } from "../../use-today.ts";
import { clock } from "../shell/clock.ts";
import { closingMs } from "../sync/held.ts";
import { asHeld, heldCard } from "./held-order.ts";
import { createKeptLoans } from "./kept-loans.ts";

/** Each place that shows `LoanCard`s keeps those given back there. */
export const keptLoans = {
  /** The list of the People tab. */
  people: createKeptLoans(clock, closingMs),
  /** A person's own page. */
  person: createKeptLoans(clock, closingMs),
  today: createKeptLoans(clock, closingMs),
};

export type CardBox = keyof typeof keptLoans;

export const useKeptLoans = (box: CardBox) =>
  useSyncExternalStore(keptLoans[box].subscribe, keptLoans[box].view);

/** The cards of a box, or of one person in it, those just given back among them. */
export function useOpenLoans(box: CardBox, contactId?: string) {
  const today = useToday();
  const kept = useKeptLoans(box).ids;
  const cards = useLocalData((db) => openLoans(db, today, { contactId, kept }));
  const held = useSyncExternalStore(heldCard.subscribe, heldCard.view);
  return asHeld(cards, held?.box === box ? held : null);
}
