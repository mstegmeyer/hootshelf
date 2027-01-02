import { actionTimes, createAction } from "@hootshelf/core";
import { browserClock } from "../../lib/browser-clock";
import type { ToastOptions } from "./toast";

type Undoable<T> = {
  undo(result: T): Promise<unknown>;
  /** Whether this result can be taken back; if not, only "done" shows. */
  canUndo?(result: T): boolean;
  undoMs?: number;
  /** What happened, said at the bottom with "Undo" when the button is gone. */
  gone?: string;
};
type NotUndoable = { [Key in keyof Undoable<never>]?: undefined };

export type ActionOptions<T> = {
  run(): Promise<T>;
  /** The data is final: the offer to undo is over or was used, or there is none. */
  settled?(result: T): void;
  /** Why it failed, where `useErrorMessage` has no words of its own. */
  errorMessage?(error: Error): string;
  /**
   * Whether trying again cannot help. The button starts over then, and the
   * reason comes at the bottom.
   */
  isFinal?(error: Error): boolean;
} & (Undoable<T> | NotUndoable);

type Given<T> = Pick<ActionOptions<T>, "run" | "settled" | "isFinal"> &
  Partial<Undoable<T>> & {
    toast(options: ToastOptions): void;
    errorMessage(error: Error): string;
    retryLabel: string;
  };

/**
 * The action of one button, with a message at the bottom for what the button
 * can no longer show once it is gone. `update` brings the functions of the
 * newest render. Whether there is an undo, and for how long, stays as it was
 * at first: one that is no longer given is kept, since it may be on offer.
 */
export function createButtonAction<T>(first: Given<T>) {
  let given = first;
  const undoMs = first.undo && (first.undoMs ?? actionTimes.undo);

  const isFinal = (error: Error) => given.isFinal?.(error) ?? false;
  const takeBack = (undo: () => Promise<void>) =>
    void undo().catch((error: Error) => {
      const retry = { label: given.retryLabel, onClick: () => takeBack(undo) };
      given.toast({
        message: given.errorMessage(error),
        tone: "error",
        duration: undoMs,
        actions: isFinal(error) ? undefined : [retry],
      });
    });

  const action = createAction<T>({
    run: () => given.run(),
    undo: first.undo && (async (result) => given.undo?.(result)),
    canUndo: (result) => given.canUndo?.(result) ?? true,
    isFinal,
    settled: (result) => {
      // An error passed on would count as a failure of what just went well.
      try {
        given.settled?.(result);
      } catch (error) {
        reportError(error);
      }
    },
    left: (undo) => {
      if (!given.gone || !undoMs) return;
      given.toast({
        message: given.gone,
        undo: { ms: undoMs, onClick: () => takeBack(undo) },
      });
    },
    failedAway: (error) =>
      given.toast({ message: given.errorMessage(error), tone: "error" }),
    undoMs,
    clock: browserClock,
  });

  return {
    ...action,
    undoMs,
    update(next: Given<T>) {
      const { undo, canUndo, gone } = next.undo ? next : given;
      given = { ...next, undo, canUndo, gone };
    },
  };
}
