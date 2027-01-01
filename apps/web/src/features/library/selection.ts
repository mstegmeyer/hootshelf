import { maxBookBatch } from "@hootshelf/core";

/** The books chosen in the library's selection mode, by id. */
export type Selection = ReadonlySet<string>;

/** The selection with `id` added, or taken out when it was in. */
export function toggled(selection: Selection, id: string): Selection {
  const next = new Set(selection);
  if (!next.delete(id)) next.add(id);
  return next;
}

/**
 * `toggled`, and with it every book shown between `anchor`, the one pressed
 * before, and `id`.
 */
export function ranged(
  selection: Selection,
  shownIds: string[],
  anchor: string,
  id: string,
): Selection {
  const from = shownIds.indexOf(anchor);
  const to = shownIds.indexOf(id);
  if (from < 0 || to < 0) return toggled(selection, id);
  const next = new Set(selection);
  const on = !selection.has(id);
  for (const between of shownIds.slice(
    Math.min(from, to),
    Math.max(from, to) + 1,
  )) {
    if (on) next.add(between);
    else next.delete(between);
  }
  return next;
}

/** The selection with every one of `ids` in it. */
export function withAll(selection: Selection, ids: string[]): Selection {
  return new Set([...selection, ...ids]);
}

/**
 * The selected books among those shown, in the order shown: a book that a
 * change or a refetch took out of the list is no longer acted on.
 */
export function selectedShown(selection: Selection, shownIds: string[]) {
  return shownIds.filter((id) => selection.has(id));
}

/** What a move did, in books: how many moved and how many stayed as they were. */
export function moveOutcome(bookIds: string[], result: { skipped: string[] }) {
  const skipped = new Set(result.skipped);
  return {
    moved: bookIds.filter((id) => !skipped.has(id)).length,
    skipped: skipped.size,
  };
}

/** `items` in the parts that one request takes. */
export const chunked = <T>(items: T[]) =>
  Array.from({ length: Math.ceil(items.length / maxBookBatch) }, (_, i) =>
    items.slice(i * maxBookBatch, (i + 1) * maxBookBatch),
  );

/**
 * Sends `items` part by part. A part that fails ends it: `error` says why,
 * `sent` and `answers` what had been done by then. Throws when nothing had.
 */
export async function inParts<T, A>(
  items: T[],
  send: (part: T[]) => Promise<A>,
) {
  const sent: T[] = [];
  const answers: A[] = [];
  for (const part of chunked(items)) {
    try {
      answers.push(await send(part));
    } catch (error) {
      if (answers.length === 0) throw error;
      return { sent, answers, error: error as Error };
    }
    sent.push(...part);
  }
  return { sent, answers, error: undefined };
}
