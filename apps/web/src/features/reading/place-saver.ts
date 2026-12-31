import type { ActionView } from "@hootshelf/core";
import { createButtonAction } from "../../components/ui/button-action";
import type { ToastOptions } from "../../components/ui/toast";

/** Where a reading stands: a page, or a time in the audio in milliseconds. */
export type Place = { page: number } | { time: number };
export type Entry = Place & { id: string; date: string };

type Given<State> = {
  add(entry: Entry): Promise<State>;
  /** Takes an entry that is gone already as done. */
  remove(id: string): Promise<unknown>;
  /** Brings what the screen shows up to date. */
  refresh(): Promise<unknown>;
  saved(place: number): void;
  /** The entry was the last page: the book is read, which has its own undo. */
  finished(state: State): void;
  toast(options: ToastOptions): void;
  errorMessage(error: Error): string;
  retryLabel: string;
};

type Move = {
  entry: Entry;
  /** The ids of the entries it takes the place of. */
  clears: string[];
  /** The entry its undo brings back. */
  restores: Entry | null;
  /** "over" once it can no longer be undone, or was. */
  state: "saving" | "failed" | "saved" | "over";
  isRefreshed: boolean;
  isPressed: boolean;
  action: ReturnType<typeof createButtonAction>;
};

type View = ActionView & {
  /** The place moved to, until the refreshed data has it. */
  to: number | null;
  /** The button beside the place was pressed, to undo or to try again. */
  isPressed: boolean;
  isUndoing: boolean;
};

const nothing: View = {
  phase: "idle",
  error: null,
  to: null,
  isPressed: false,
  isUndoing: false,
};

const amount = (place: Place) => ("page" in place ? place.page : place.time);

/** What a move made after `before` replaces, and where its undo leads. */
function following(before: Move | null): Pick<Move, "clears" | "restores"> {
  if (!before || before.state === "over") return { clears: [], restores: null };
  const { entry, clears, restores, state } = before;
  return {
    // One that failed may have got as far as its entry.
    clears: state === "saved" ? [entry.id] : [entry.id, ...clears],
    restores: state === "failed" ? restores : entry,
  };
}

/**
 * Saves the places moved to in one book, the last of them with an undo. A move
 * made while the one before can still be undone replaces its entry: trying out
 * a place leaves one entry in the history, not one for every touch. Whatever
 * is sent goes out in turn, and new entries before old ones go, so that a lost
 * connection never loses the place.
 */
export function createPlaceSaver<
  State extends { current: { status: string } | null },
>(first: Given<State>) {
  let given = first;
  let last: Move | null = null;
  let view = nothing;
  let turn: Promise<unknown> = Promise.resolve();
  const listeners = new Set<() => void>();

  const inTurn = <T>(step: () => Promise<T>): Promise<T> => {
    const answer = turn.then(step);
    turn = answer.catch(() => {});
    return answer;
  };

  const show = () => {
    if (last) {
      const { action, entry, state, isRefreshed, isPressed } = last;
      view = {
        ...action.view(),
        to: isRefreshed ? null : amount(entry),
        isPressed,
        isUndoing: state === "over",
      };
    } else {
      view = nothing;
    }
    for (const listener of listeners) listener();
  };

  const follow = (next: Move | null) => {
    const before = last;
    last = next;
    // After it is no longer the last one, so that it says nothing any more.
    before?.action.leave();
  };

  const refresh = (move: Move) =>
    void given.refresh().then(() => {
      move.isRefreshed = true;
      if (move === last) show();
    });

  const send = async (move: Move) => {
    const answer = await given.add(move.entry);
    if (answer.current?.status === "read") {
      if (move === last) follow(null);
      show();
      given.finished(answer);
      return;
    }
    for (const id of move.clears) await given.remove(id);
  };

  const takeBack = async ({ entry, restores }: Move) => {
    if (restores) await given.add(restores);
    await given.remove(entry.id);
  };

  /** Runs a step of a move, which is in `failed` when it does not get through. */
  const run = async (
    move: Move,
    step: (move: Move) => Promise<void>,
    during: Move["state"],
    failed: Move["state"],
  ) => {
    move.state = during;
    try {
      await inTurn(() => step(move));
    } catch (error) {
      move.state = failed;
      throw error;
    }
    refresh(move);
  };

  const save = (entry: Entry, gone: string) => {
    const move: Move = {
      entry,
      ...following(last),
      state: "saving",
      isRefreshed: false,
      isPressed: false,
      action: createButtonAction({
        run: async () => {
          await run(move, send, "saving", "failed");
          move.state = "saved";
          if (move === last) given.saved(amount(entry));
        },
        undo: () => run(move, takeBack, "over", "saved"),
        settled: () => {
          move.state = "over";
        },
        gone,
        toast: (options) => {
          if (move === last) given.toast(options);
        },
        errorMessage: (error) => given.errorMessage(error),
        retryLabel: given.retryLabel,
      }),
    };
    follow(move);
    move.action.subscribe(() => {
      if (move === last) show();
    });
    move.action.press();
  };

  return {
    save,
    /** For the button beside the place: takes the move back, or tries it again. */
    press() {
      if (!last) return;
      last.isPressed = true;
      last.action.press();
      // The step has only just said whether it takes the move back.
      show();
    },
    /** Gives up a move that failed. */
    forget() {
      follow(null);
      show();
    },
    /** The ids of the entries that the next move would replace. */
    replaces: () => following(last).clears,
    /** Resolves once everything sent so far is answered. */
    answered: () => turn,
    leave: () => last?.action.leave(),
    view: () => view,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    update(next: Partial<Given<State>>) {
      given = { ...given, ...next };
    },
  };
}
