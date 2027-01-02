import { useSyncExternalStore } from "react";
import { onSessionReset } from "../session/session.ts";
import { announce } from "../shell/announce.tsx";

type Added = {
  /** Books added since the scanner opened. */
  count: number;
  /** The confirmation of the last one. */
  message: string | undefined;
};

// Shared by the scanner and the sheets it opens, which are screens of their
// own: each add counts in the scanner's session.
let added: Added = { count: 0, message: undefined };
const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function update(next: Added) {
  added = next;
  for (const listener of listeners) listener();
}

export const useAdded = () => useSyncExternalStore(subscribe, () => added);

export const getAdded = () => added;

// Spoken here rather than by the screens that draw it: they lie on top of each
// other and would say it twice.
export function reportAdded(message: string) {
  announce(message);
  countAdded(message);
}

/** As `reportAdded`, where something else speaks the message. */
export function countAdded(message: string) {
  update({ count: added.count + 1, message });
}

/** Shows a message without counting a book, such as one kept for later. */
export function reportMessage(message: string | undefined) {
  if (message) announce(message);
  update({ ...added, message });
}

export const startSession = () => update({ count: 0, message: undefined });

// The count and the message name books of the copy that is about to be emptied.
onSessionReset(startSession);
