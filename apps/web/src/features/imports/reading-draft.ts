import { useMemo, useSyncExternalStore } from "react";
import type { RowAction } from "./reading-choices";

/** The preview under way, which a reload finds again. */
export const readingImportKey = "hootshelf.readingImportId";
const draftKey = "hootshelf.readingImportDraft";

/** What was decided about a preview's rows, and what of it has arrived. */
type Stored = {
  id: string;
  overrides: [number, RowAction][];
  sent: number[];
};

const listeners = new Set<() => void>();
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

const parse = (raw: string | null, id: string | undefined) => {
  const stored = raw ? (JSON.parse(raw) as Stored) : null;
  const own = stored && stored.id === id ? stored : null;
  return {
    overrides: new Map(own?.overrides),
    sent: new Set(own?.sent),
  };
};

function write(id: string, change: (draft: ReturnType<typeof parse>) => void) {
  // A late word on a preview that is gone must not take the next one's place.
  if (sessionStorage.getItem(readingImportKey) !== id) return;
  const draft = parse(sessionStorage.getItem(draftKey), id);
  change(draft);
  sessionStorage.setItem(
    draftKey,
    JSON.stringify({
      id,
      overrides: [...draft.overrides],
      sent: [...draft.sent],
    } satisfies Stored),
  );
  for (const listener of listeners) listener();
}

export const decideRows = (
  id: string,
  changes: readonly (readonly [number, RowAction | undefined])[],
) =>
  write(id, ({ overrides }) => {
    for (const [index, action] of changes) {
      if (action) overrides.set(index, action);
      else overrides.delete(index);
    }
  });

export const markSent = (id: string, indices: readonly number[]) =>
  write(id, ({ sent }) => {
    for (const index of indices) sent.add(index);
  });

export function forgetReadingImport() {
  sessionStorage.removeItem(readingImportKey);
  sessionStorage.removeItem(draftKey);
  for (const listener of listeners) listener();
}

export function useReadingDraft(id: string | undefined) {
  const raw = useSyncExternalStore(subscribe, () =>
    sessionStorage.getItem(draftKey),
  );
  return useMemo(() => parse(raw, id), [raw, id]);
}
