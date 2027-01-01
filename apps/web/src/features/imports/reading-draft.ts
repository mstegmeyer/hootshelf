import { useMemo, useSyncExternalStore } from "react";
import type { RowAction } from "./reading-choices";

/** The preview under way, which a reload finds again. */
export const readingImportKey = "hootshelf.readingImportId";
const draftKey = "hootshelf.readingImportDraft";

/** What was decided about a preview's rows. */
type Stored = {
  id: string;
  overrides: [number, RowAction][];
  /** What rows that were left out had been answered before. */
  before: [number, RowAction][];
  /** Whether an import was sent and no answer to it arrived. */
  unanswered: boolean;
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
    before: new Map(own?.before),
    unanswered: own?.unanswered ?? false,
  };
};

export const storedDraft = (id: string) =>
  parse(sessionStorage.getItem(draftKey), id);

function write(id: string, change: (draft: ReturnType<typeof parse>) => void) {
  // A late word on a preview that is gone must not take the next one's place.
  if (sessionStorage.getItem(readingImportKey) !== id) return;
  const draft = storedDraft(id);
  change(draft);
  sessionStorage.setItem(
    draftKey,
    JSON.stringify({
      id,
      overrides: [...draft.overrides],
      before: [...draft.before],
      unanswered: draft.unanswered,
    } satisfies Stored),
  );
  for (const listener of listeners) listener();
}

const set = (
  map: Map<number, RowAction>,
  index: number,
  action: RowAction | undefined,
) => {
  if (action) map.set(index, action);
  else map.delete(index);
};

export const decideRows = (
  id: string,
  changes: readonly (readonly [number, RowAction | undefined])[],
) =>
  write(id, ({ overrides, before }) => {
    for (const [index, action] of changes) {
      const had = overrides.get(index);
      if (action === "skip" && had !== "skip") set(before, index, had);
      set(overrides, index, action);
    }
  });

/** Takes "leave it out" back: the row has its earlier answer again. */
export const putBackRow = (id: string, index: number) =>
  write(id, ({ overrides, before }) =>
    set(overrides, index, before.get(index)),
  );

export const markUnanswered = (id: string) =>
  write(id, (draft) => {
    draft.unanswered = true;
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
