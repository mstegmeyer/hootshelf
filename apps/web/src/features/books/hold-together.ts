import { maxBookBatch } from "@hootshelf/core";
import type { useHeldDeletions } from "../../lib/held";
import { heldBook, type Removable } from "./removal";

/** The books held last, to which the next ones are added while they wait. */
let heldTogether: Removable[] = [];

/**
 * The books to hold when some are `removed`: those that wait already join
 * them, because there is only one message to undo from. They are sent instead
 * when one request could not take them all. None when all of them are held
 * already, as after a double click.
 */
export function joinWaiting(
  {
    keys,
    sending,
    undo,
    send,
  }: Pick<
    ReturnType<typeof useHeldDeletions>,
    "keys" | "sending" | "undo" | "send"
  >,
  removed: Removable[],
) {
  const added = removed.filter(({ id }) => !keys().has(heldBook(id)));
  if (added.length === 0) return [];
  const waiting = heldTogether.filter(
    ({ id }) => keys().has(heldBook(id)) && !sending().has(heldBook(id)),
  );
  const [first] = waiting;
  if (first && waiting.length + added.length > maxBookBatch) {
    void send(heldBook(first.id));
    heldTogether = added;
  } else {
    heldTogether = [...waiting, ...added];
  }
  // Their copies and files as well, which go with them and come back with them.
  for (const { id } of heldTogether) undo(heldBook(id));
  return heldTogether;
}
