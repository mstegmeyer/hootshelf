import type { DetailKey } from "@hootshelf/core";
import {
  type BookChange,
  type DetailReason,
  detailBefore,
  detailChange,
  detailDraft,
  detailStill,
  type EditedBook,
} from "./book-details.ts";
import { createNoteSaver } from "./note-draft.ts";

type OpenRow = {
  key: DetailKey;
  /** What the field held as it opened; a field left like that saves nothing. */
  start: string;
  draft: string;
  save(draft: string, start: string): Promise<boolean>;
};

export type DetailState = {
  /** The one row being typed in. */
  open: OpenRow | null;
  errors: Partial<Record<DetailKey, DetailReason | Error>>;
  saving: ReadonlySet<DetailKey>;
  /** What was saved and may still be taken back. */
  undos: Partial<Record<DetailKey, { change: BookChange; before: BookChange }>>;
};

/**
 * One book's rows as they are changed. It outlives the page, so that what was
 * typed and refused is there again.
 */
export function createDetailEditor(
  send: (change: BookChange) => Promise<unknown>,
) {
  let state: DetailState = {
    open: null,
    errors: {},
    saving: new Set(),
    undos: {},
  };
  const listeners = new Set<() => void>();
  const set = (next: Partial<DetailState>) => {
    state = { ...state, ...next };
    for (const listener of listeners) listener();
  };
  const without = <T>(of: Partial<Record<DetailKey, T>>, key: DetailKey) => {
    const { [key]: _, ...rest } = of;
    return rest as Partial<Record<DetailKey, T>>;
  };
  let latest: EditedBook;
  let wanted = 0;

  /** Sends one row's change. Resolves to false when it was refused. */
  const run = async (key: DetailKey, change: BookChange) => {
    set({
      saving: new Set([...state.saving, key]),
      errors: without(state.errors, key),
      undos: without(state.undos, key),
    });
    try {
      await send(change);
      return true;
    } catch (error) {
      set({ errors: { ...state.errors, [key]: error as Error } });
      return false;
    } finally {
      set({ saving: new Set([...state.saving].filter((k) => k !== key)) });
    }
  };

  const commit = async (key: DetailKey, change: BookChange) => {
    const before = detailBefore(latest, key);
    if (!(await run(key, change))) return false;
    set({ undos: { ...state.undos, [key]: { change, before } } });
    return true;
  };

  const saverFor = (key: DetailKey) =>
    createNoteSaver(async (draft) => {
      const typed = detailChange(latest, key, draft);
      const start = detailChange(latest, key, state.open?.start ?? "");
      if (JSON.stringify(typed) === JSON.stringify(start)) return;
      if ("reason" in typed) {
        set({ errors: { ...state.errors, [key]: typed.reason } });
        throw new Error(typed.reason);
      }
      if (!(await commit(key, typed.change))) throw new Error(key);
    });

  const save = async (book: EditedBook) => {
    latest = book;
    const open = state.open;
    if (!open) return true;
    const { draft, start, save: saver } = open;
    if (!(await saver(draft, start))) return false;
    const now = state.open;
    if (now?.save === saver) {
      set(
        now.draft === draft
          ? { open: null, errors: without(state.errors, now.key) }
          : { open: { ...now, start: draft } },
      );
    }
    return true;
  };

  return {
    state: () => state,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    save,
    /** Opens a row, once the one open until then is saved. */
    async open(book: EditedBook, key: DetailKey) {
      latest = book;
      if (state.open?.key === key) return;
      wanted += 1;
      const mine = wanted;
      if (state.open && !(await save(book))) return;
      if (mine !== wanted) return;
      const start = detailDraft(latest, key).trim();
      set({
        open: { key, start, draft: start, save: saverFor(key) },
        errors: without(state.errors, key),
      });
    },
    type(draft: string) {
      if (state.open) set({ open: { ...state.open, draft } });
    },
    /** For a value chosen or taken rather than typed. */
    async apply(book: EditedBook, key: DetailKey, draft: string) {
      latest = book;
      if (state.saving.has(key) || draft === detailDraft(book, key)) return;
      const typed = detailChange(book, key, draft);
      if ("reason" in typed) {
        set({ errors: { ...state.errors, [key]: typed.reason } });
        return;
      }
      await commit(key, typed.change);
    },
    async undo(book: EditedBook, key: DetailKey) {
      const offer = state.undos[key];
      if (!offer) return;
      if (!detailStill(book, key, offer.change)) {
        set({ undos: without(state.undos, key) });
        return;
      }
      if (!(await run(key, offer.before))) {
        set({ undos: { ...state.undos, [key]: offer } });
      }
    },
    expire(key: DetailKey) {
      set({ undos: without(state.undos, key) });
    },
    /** The page is left: nothing is offered any more when it comes back. */
    leave() {
      const key = state.open?.key;
      const error = key && state.errors[key];
      set({ undos: {}, errors: error ? { [key]: error } : {} });
    },
  };
}

export type DetailEditor = ReturnType<typeof createDetailEditor>;
