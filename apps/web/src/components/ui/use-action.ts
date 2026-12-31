import {
  type ActionView,
  actionTimes,
  type Clock,
  createAction,
} from "@hootshelf/core";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { useTranslation } from "react-i18next";
import { useErrorMessage } from "../../lib/use-error-message";
import { useToast } from "./toast";

const browserClock: Clock = {
  set: (run, ms) => window.setTimeout(run, ms),
  clear: (timer) => window.clearTimeout(timer as number | undefined),
};

export type Action = ActionView & {
  press(): void;
  /** How long the undo is on offer, in milliseconds; missing when there is none. */
  undoMs?: number;
};

/**
 * What a button does and how that went, for an `ActionButton`. Whether there is
 * an `undo`, and for how long, is settled on the first render. When the button
 * goes away before the end, a message at the bottom takes over: `gone` with
 * "Undo", or the reason of a failure.
 */
export function useAction<T>(options: {
  run(): Promise<T>;
  undo?(result: T): Promise<unknown>;
  /** The data is final: the offer to undo is over or was used, or there is none. */
  settled?(result: T): void;
  undoMs?: number;
  /** What happened, for when the button is gone. Without it, only a failure is told. */
  gone?: string;
}): Action {
  const { t } = useTranslation("common");
  const toast = useToast();
  const errorMessage = useErrorMessage();
  const undoMs = options.undo && (options.undoMs ?? actionTimes.undo);

  const offerUndo = (
    message: string,
    label: string,
    undo: () => Promise<void>,
  ) =>
    toast({
      message,
      duration: undoMs,
      actions: [
        {
          label,
          onClick: () =>
            undo().catch((error: Error) =>
              offerUndo(errorMessage(error), t("errors.retry"), undo),
            ),
        },
      ],
    });

  const given = {
    ...options,
    left: (undo: () => Promise<void>) => {
      if (options.gone) offerUndo(options.gone, t("action.undo"), undo);
    },
    failedAway: (error: Error) => toast({ message: errorMessage(error) }),
  };
  const latest = useRef(given);
  latest.current = given;

  const [action] = useState(() =>
    createAction<T>({
      run: () => latest.current.run(),
      undo: options.undo && (async (result) => latest.current.undo?.(result)),
      settled: (result) => latest.current.settled?.(result),
      left: (undo) => latest.current.left(undo),
      failedAway: (error) => latest.current.failedAway(error),
      undoMs,
      clock: browserClock,
    }),
  );
  useEffect(() => action.leave, [action]);

  const view = useSyncExternalStore(action.subscribe, action.view);
  return { ...view, press: action.press, undoMs };
}
