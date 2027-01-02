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
};

export type DetailState = {
  /** The one row being typed in. */
  open: OpenRow | null;
  errors: Partial<Record<DetailKey, DetailReason | Error>>;
  saving: ReadonlySet<DetailKey>;
  /** What was saved and may still be taken back. */
  undos: Partial<Record<DetailKey, { change: BookChange; before: BookChange }>>;
};

type Book = {
  send(change: BookChange): Promise<unknown>;
  /** The book as the phone's copy has it now. */
  read(): EditedBook;
  /** Fetches what changed elsewhere into the copy. */
  refresh(): Promise<unknown>;
};

/**
 * One book's rows as they are changed. It outlives the page, so that what was
 * typed and refused is there again.
 */
export function createDetailEditor({ send, read, refresh }: Book) {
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
  const turns: Partial<Record<DetailKey, Promise<unknown>>> = {};
  const savers: Partial<Record<DetailKey, ReturnType<typeof createNoteSaver>>> =
    {};
  /** The draft each row last asked to have saved, while that is under way. */
  const underWay = new Map<DetailKey, string>();
  /** Rows whose next save waits for one under way. */
  const chained = new Set<DetailKey>();
  let wanted = 0;

  /** Runs what writes a row one after the other. */
  const inTurn = <T>(key: DetailKey, task: () => Promise<T>) => {
    const next = (turns[key] ?? Promise.resolve()).then(task);
    turns[key] = next.catch(() => {});
    return next;
  };

  /** Writes one row. Resolves to false when that was refused. */
  const run = async (key: DetailKey, write: () => Promise<unknown>) => {
    set({
      saving: new Set([...state.saving, key]),
      errors: without(state.errors, key),
      undos: without(state.undos, key),
    });
    try {
      await write();
      return true;
    } catch (error) {
      set({
        errors: {
          ...state.errors,
          [key]: error as DetailReason | Error,
        },
      });
      return false;
    } finally {
      set({ saving: new Set([...state.saving].filter((k) => k !== key)) });
    }
  };

  /** Saves a draft as its row's change and offers to take it back. */
  const commit = async (
    key: DetailKey,
    draft: string,
    earlier?: BookChange,
  ) => {
    let offer: NonNullable<DetailState["undos"][DetailKey]> | undefined;
    const saved = await run(key, async () => {
      // The sort name goes along, which may have been changed elsewhere.
      if (key === "authors") await refresh();
      const typed = detailChange(read(), key, draft);
      if ("reason" in typed) throw typed.reason;
      const before = earlier ?? detailBefore(read(), key);
      await send(typed.change);
      offer = {
        before,
        change:
          key === "series"
            ? {
                ...typed.change,
                seriesPosition: read().series?.position ?? null,
              }
            : typed.change,
      };
    });
    if (offer) set({ undos: { ...state.undos, [key]: offer } });
    return saved;
  };

  const saverFor = (key: DetailKey) =>
    createNoteSaver((draft, written) => {
      // Asked now: a later save may be waiting by the time it is this one's turn.
      const waited = chained.delete(key);
      return inTurn(key, async () => {
        const earlier = waited ? state.undos[key]?.before : undefined;
        const typed = detailChange(read(), key, draft);
        const old = detailChange(read(), key, written);
        if (JSON.stringify(typed) === JSON.stringify(old)) return;
        if (!(await commit(key, draft, earlier))) throw new Error(key);
      });
    });

  const save = async () => {
    const open = state.open;
    if (!open) return true;
    const { key, draft, start } = open;
    const other = underWay.get(key);
    if (other !== undefined && other !== draft) chained.add(key);
    underWay.set(key, draft);
    savers[key] ??= saverFor(key);
    const saved = await savers[key](draft, start);
    if (underWay.get(key) === draft) underWay.delete(key);
    if (!saved) return false;
    const now = state.open;
    if (now?.key === key) {
      set(
        now.draft === draft
          ? { open: null, errors: without(state.errors, key) }
          : { open: { ...now, start: draft.trim() } },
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
    async open(key: DetailKey) {
      if (state.open?.key === key) return;
      wanted += 1;
      const mine = wanted;
      if (state.open && !(await save())) return;
      if (mine !== wanted) return;
      const start = detailDraft(read(), key).trim();
      set({
        open: { key, start, draft: start },
        errors: without(state.errors, key),
      });
    },
    type(draft: string) {
      if (state.open) set({ open: { ...state.open, draft } });
    },
    /** Closes the open row and keeps the value the book has. */
    cancel() {
      if (!state.open) return;
      set({ open: null, errors: without(state.errors, state.open.key) });
    },
    /** For a value chosen or taken rather than typed. */
    async apply(key: DetailKey, draft: string) {
      // The field would otherwise write its older text over it.
      if (state.open?.key === key) set({ open: null });
      await inTurn(key, async () => {
        if (draft === detailDraft(read(), key)) return;
        await commit(key, draft);
      });
    },
    async undo(key: DetailKey) {
      const offer = state.undos[key];
      if (!offer) return;
      set({ undos: without(state.undos, key) });
      await inTurn(key, async () => {
        if (!detailStill(read(), key, offer.change)) return;
        if (!(await run(key, () => send(offer.before)))) {
          set({ undos: { ...state.undos, [key]: offer } });
        }
      });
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
