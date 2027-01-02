import type { Clock } from "@hootshelf/core";

export type KeptLoans = {
  /** They keep their card although they are returned. */
  ids: readonly string[];
  /** Those of them whose card is folding away. */
  folding: ReadonlySet<string>;
};

/**
 * The loans just given back in one list of cards. Each card stays in its place
 * while "Undo" is on offer, whatever a pull or another card does meanwhile, and
 * folds away after it.
 */
export function createKeptLoans(clock: Clock, foldMs: number) {
  const listeners = new Set<() => void>();
  let view: KeptLoans = { ids: [], folding: new Set() };

  const show = (next: Partial<KeptLoans>) => {
    view = { ...view, ...next };
    for (const listener of listeners) listener();
  };
  const without = (id: string): KeptLoans => ({
    ids: view.ids.filter((other) => other !== id),
    folding: new Set([...view.folding].filter((other) => other !== id)),
  });
  const release = (id: string) => {
    if (view.ids.includes(id)) show(without(id));
  };

  return {
    keep(id: string) {
      if (!view.ids.includes(id)) show({ ids: [...view.ids, id] });
    },
    /** It was taken back: the card stands for an open loan again. */
    release,
    /** Its time is over. Does nothing for one that was taken back. */
    fold(id: string) {
      if (!view.ids.includes(id) || view.folding.has(id)) return;
      show({ folding: new Set([...view.folding, id]) });
      clock.set(() => release(id), foldMs);
    },
    view: () => view,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}
