import type { ActionView } from "@hootshelf/core";
import { createButtonAction } from "../../components/ui/button-action";
import type { ToastOptions } from "../../components/ui/toast";

/** Where a reading stands: a page, or a time in the audio in milliseconds. */
export type Place = { page: number } | { time: number };
export type Entry = Place & { id: string; date: string; readingId: string };

/**
 * For whoever waits for a place: it did not arrive. Why is said already, beside
 * the place or at the bottom.
 */
export class PlaceNotSaved extends Error {
  /** Null when it would not have counted, and so was not sent. */
  readonly reason: Error | null;

  constructor(reason: Error | null) {
    super("place_not_saved");
    this.reason = reason;
  }
}

/** An entry that has finished its book, and the state since then. */
export type LastPage<State> = { entry: Entry; state: State };

type Given<State> = {
  /**
   * Answers with the state when the entry has finished the book. Once `hurried`
   * resolves, the request must not wait for anything.
   */
  add(entry: Entry, hurried: Promise<void>): Promise<State | null>;
  /** Takes an entry that is gone already as done. */
  remove(id: string): Promise<unknown>;
  /** Brings what the screen shows up to date. */
  refresh(): Promise<unknown>;
  saved(place: number): void;
  /** The entry was the last page: the book is read, which has its own undo. */
  finished(state: State): void;
  /** Another entry would stay the latest, so this one was not sent. */
  outranked(entry: Entry): void;
  /** Returns how to close it. */
  toast(options: ToastOptions): () => void;
  errorMessage(error: Error): string;
  /** Whether trying again cannot help. */
  isFinal(error: Error): boolean;
  retryLabel: string;
};

type Told = {
  /** What happened, said at the bottom with "Undo" when the page was left. */
  gone: string;
  /**
   * Whether another entry than the ones it replaces would stay the latest.
   * In a hurry it answers with what is known already.
   */
  isOutranked(replaced: string[], isHurried?: true): Promise<boolean>;
};

type Move<State> = Told & {
  entry: Entry;
  /** The one before, until this one is sent and takes its place. */
  before: Move<State> | null;
  /** The ids of the entries it still has to remove. */
  clears: string[];
  /** The entry its undo brings back. */
  restores: Entry | null;
  /** "over" once it can no longer be undone, or was. */
  state: "checking" | "outranked" | "saving" | "failed" | "saved" | "over";
  /** Why its last step did not get through. */
  error: Error | null;
  /** What it answered with when it finished the book. */
  finished: State | null;
  /** Whoever waits for it decides what becomes of the book. */
  isAwaited: boolean;
  /** It is for good: no undo is offered once it is saved. */
  isKept: boolean;
  isRefreshed: boolean;
  isPressed: boolean;
  /** Closes the message that offers its undo. */
  closeOffer(): void;
  action: ReturnType<typeof createButtonAction>;
};

type View = ActionView & {
  /** The id of the entry of the last move. */
  entryId: string | null;
  /** The place moved to, until the refreshed data has it. */
  to: number | null;
  /** The button beside the place was pressed, to undo or to try again. */
  isPressed: boolean;
  isUndoing: boolean;
};

const nothing: View = {
  phase: "idle",
  error: null,
  entryId: null,
  to: null,
  isPressed: false,
  isUndoing: false,
};

const amount = (place: Place) => ("page" in place ? place.page : place.time);

/** What a move made after `before` replaces, and where its undo leads. */
function following<State>(
  before: Move<State> | null,
): Pick<Move<State>, "before" | "clears" | "restores"> {
  if (!before || before.state === "over") {
    return { before, clears: [], restores: null };
  }
  const { entry, clears, restores, state } = before;
  // Nothing of it was sent, and now it never will be.
  if (state === "checking") return { before: before.before, clears, restores };
  return {
    before,
    // One that failed may have got as far as its entry.
    clears: [entry.id, ...clears],
    restores: state === "failed" ? restores : entry,
  };
}

/** A signal that can be given again and again: each reaches who waits by then. */
function createSignal() {
  let give = () => {};
  let given = Promise.resolve();
  const renew = () => {
    given = new Promise((resolve) => {
      give = resolve;
    });
  };
  renew();
  return {
    next: () => given,
    give() {
      give();
      renew();
    },
  };
}

/**
 * Saves the places moved to in one book, the last of them with an undo. A move
 * made while the one before can still be undone replaces its entry: trying out
 * a place leaves one entry in the history, not one for every touch. Whatever
 * is sent goes out in turn, and new entries before old ones go, so that a lost
 * connection never loses the place.
 */
export function createPlaceSaver<State extends object>(first: Given<State>) {
  let given = first;
  let last: Move<State> | null = null;
  /** The last page, until the screen shows that it has finished the book. */
  let finishing: Move<State> | null = null;
  let view = nothing;
  let turn: Promise<unknown> = Promise.resolve();
  const hurry = createSignal();
  const listeners = new Set<() => void>();

  const inTurn = <T>(step: (hurried: Promise<void>) => Promise<T>) => {
    const hurried = hurry.next();
    const answer = Promise.race([turn, hurried]).then(() => step(hurried));
    turn = answer.catch(() => {});
    return answer;
  };

  const show = () => {
    if (last) {
      const { action, entry, state, isRefreshed, isPressed } = last;
      view = {
        ...action.view(),
        entryId: entry.id,
        to: isRefreshed ? null : amount(entry),
        isPressed,
        isUndoing: state === "over",
      };
    } else {
      view = nothing;
    }
    for (const listener of listeners) listener();
  };

  /** Puts another move in the last one's place, which says nothing any more. */
  const follow = (next: Move<State> | null) => {
    const before = last;
    last = next;
    before?.before?.action.leave();
    before?.action.leave();
    show();
  };

  const refresh = (move: Move<State>) =>
    void given.refresh().then(() => {
      move.isRefreshed = true;
      if (move === finishing) finishing = null;
      if (move === last) show();
    });

  /** Adds an entry, then removes others. Answers when that finished the book. */
  const exchange = async (
    entry: Entry | null,
    ids: string[],
    hurried: Promise<void>,
  ) => {
    const requests: Promise<unknown>[] = [];
    const send = <T>(request: Promise<T>) => {
      requests.push(request);
      return Promise.race([request, hurried]);
    };
    const finished = entry && (await send(given.add(entry, hurried)));
    if (finished) return finished;
    for (const id of ids) await send(given.remove(id));
    await Promise.all(requests);
    return null;
  };

  const put = async (move: Move<State>, hurried: Promise<void>) => {
    if (move.state === "checking") {
      const isOutranked = await Promise.race([
        move.isOutranked(move.clears),
        hurried.then(() => move.isOutranked(move.clears, true)),
      ]);
      // Another one has followed in the meantime.
      if (move !== last) return;
      if (isOutranked) {
        last = move.before;
        move.state = "outranked";
        move.action.leave();
        show();
        given.outranked(move.entry);
        return;
      }
      move.before?.action.leave();
      move.before = null;
      move.state = "saving";
    }
    const finished = await exchange(move.entry, move.clears, hurried);
    if (finished) {
      if (move === last) {
        // What it was typed into would be left for the question that follows,
        // and send it again.
        given.saved(amount(move.entry));
        follow(null);
      }
      move.finished = finished;
      finishing = move;
      if (!move.isAwaited) given.finished(finished);
      return;
    }
    move.clears = [];
  };

  const takeBack = async (move: Move<State>, hurried: Promise<void>) => {
    const { entry, restores } = move;
    // Until the undo is through, what it brings back would have to go again.
    move.clears = restores ? [restores.id] : [];
    await exchange(restores, [entry.id], hurried);
  };

  /** Runs a step of a move, which is in `failed` when it does not get through. */
  const run = async (
    move: Move<State>,
    step: typeof takeBack,
    failed: Move<State>["state"],
  ) => {
    move.error = null;
    try {
      await inTurn((hurried) => step(move, hurried));
    } catch (error) {
      move.state = failed;
      move.error = error as Error;
      // Some of it may have arrived.
      void given.refresh();
      throw error;
    }
    refresh(move);
  };

  const save = (entry: Entry, told: Told) => {
    const move: Move<State> = {
      ...told,
      entry,
      ...following(last),
      state: "checking",
      error: null,
      finished: null,
      isAwaited: false,
      isKept: false,
      isRefreshed: false,
      isPressed: false,
      closeOffer: () => {},
      action: createButtonAction({
        run: async () => {
          if (move.state === "failed") {
            move.state = "saving";
            move.isKept = false;
            move.isAwaited = false;
          }
          await run(move, put, "failed");
          if (move.state !== "saving") return;
          move.state = "saved";
          if (move === last) given.saved(amount(entry));
        },
        undo: () => {
          move.state = "over";
          return run(move, takeBack, "saved");
        },
        canUndo: () => !move.isKept,
        settled: () => {
          move.state = "over";
        },
        gone: told.gone,
        toast: (options) => {
          if (move !== last || (move.isKept && options.undo)) return;
          const close = given.toast(options);
          if (options.undo) move.closeOffer = close;
        },
        errorMessage: (error) => given.errorMessage(error),
        retryLabel: given.retryLabel,
      }),
    };
    last = move;
    move.action.subscribe(() => {
      if (move === last) show();
    });
    move.action.press();
  };

  /** Ends the undo of what is saved, and of what will be by and by. */
  const keep = () => {
    for (let move = last; move; move = move.before) {
      move.isKept = true;
      if (move.state === "saved") move.action.leave();
      move.closeOffer();
    }
  };

  const forget = () => {
    const move = last;
    if (!move) return;
    const step = move.state === "failed" ? takeBack : put;
    follow(null);
    void inTurn((hurried) => step(move, hurried))
      .catch(() => {})
      .then(() => given.refresh());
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
    /** Gives up what failed: a move, or only its undo. */
    forget,
    /** Gives up a move that has failed, once its place is saved in another way. */
    giveUp() {
      if (last?.state !== "failed") return;
      // What it was typed into would send it again.
      given.saved(amount(last.entry));
      forget();
    },
    keep,
    /**
     * Resolves once the last move is through, which is then for good. One that
     * has failed is tried again, unless that cannot help: then it is given up
     * for whatever waits here. Without `retries` a failed one stays as it is,
     * but an undo that failed is tried again even so. Rejects when it fails now.
     * Answers with the last page when that has finished the book and the screen
     * does not show it yet. Nobody was told of a finish that was waited for.
     */
    async arrive({ retries = true } = {}): Promise<LastPage<State> | null> {
      const move = last ?? finishing;
      if (
        move?.error &&
        (retries || move.state !== "failed") &&
        move.action.view().phase === "failed" &&
        !given.isFinal(move.error)
      ) {
        move.action.press();
      }
      keep();
      if (!move) {
        await turn;
        return null;
      }
      const known = move.error;
      move.isAwaited = true;
      await turn;
      const { entry, state, error, finished } = move;
      if (state === "outranked") throw new PlaceNotSaved(null);
      if (error && error !== known) {
        move.isKept = false;
        throw new PlaceNotSaved(error);
      }
      return finished && { entry, state: finished };
    },
    /** Resolves once everything sent so far is answered. */
    answered: () => turn,
    /** Sends what waits at once: the browser's page goes away. */
    hurry: hurry.give,
    /** The page was left: a message takes over from the button. */
    leave: () => last?.action.leave(),
    /** The book is no longer being read, so there is nothing left to undo. */
    drop: () => follow(null),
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
