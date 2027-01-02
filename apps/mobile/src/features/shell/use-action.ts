import { type ActionView, actionTimes, createAction } from "@hootshelf/core";
import { useNavigation } from "expo-router";
import {
  useEffect,
  useLayoutEffect,
  useState,
  useSyncExternalStore,
} from "react";
import { useTranslation } from "react-i18next";
import { useErrorMessage } from "../server/call.ts";
import { clock } from "./clock.ts";
import { isScreenReaderOn, useScreenReader } from "./screen-reader.ts";
import { showSnackbar } from "./snackbar.tsx";

type Undoable<T> = {
  /**
   * Whether there is one, and for how long, is fixed when the button appears.
   * The last one given is used even when a later render gives none.
   */
  undo(result: T): Promise<unknown>;
  undoMs?: number;
  /** What the message at the bottom says, with "Undo", once the button is gone. */
  gone?: string;
};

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
} & (Undoable<T> | { [Key in keyof Undoable<T>]?: undefined });

/** What `useAction` returns, for `ActionButton` to draw. */
export type ButtonAction = ActionView & {
  press(): void;
  /** How long the undo is on offer; missing when there is none. */
  undoMs?: number;
  /** Whether it is over after that time, which it is not for a screen reader. */
  runsOut: boolean;
  errorMessage(error: Error): string;
};

type Drawn<T> = {
  options: ActionOptions<T>;
  undoLabel: string;
  retryLabel: string;
  errorMessage(error: Error): string;
};

/** The buttons that were pressed and may still offer to undo that. */
const pressed = new Set<{ endOffer(): void }>();

/**
 * The action behind a button that draws itself again and again: `drawn` tells
 * it each time what the button was drawn with.
 */
export function createButtonAction<T>(first: Drawn<T>) {
  let now = first;
  let undoable: Undoable<T> | null = null;
  const drawn = (next: Drawn<T>) => {
    now = next;
    if (next.options.undo) undoable = next.options;
  };
  drawn(first);
  const undoMs =
    first.options.undo && (first.options.undoMs ?? actionTimes.undo);

  const isFinal = (error: Error) => now.options.isFinal?.(error) ?? false;
  const undoFromMessage = (undo: () => Promise<void>) => {
    undo().catch((error) =>
      showSnackbar({
        message: now.errorMessage(error),
        tone: "error",
        ...(!isFinal(error) && {
          action: {
            label: now.retryLabel,
            onPress: () => undoFromMessage(undo),
          },
          undoMs,
        }),
      }),
    );
  };

  const action = createAction<T>({
    run: () => now.options.run(),
    undo: first.options.undo && (async (result) => undoable?.undo(result)),
    isFinal,
    settled(result) {
      try {
        now.options.settled?.(result);
      } catch (error) {
        // Thrown on, it would make an undo that worked look failed.
        console.error(error);
      }
    },
    left(undo) {
      if (undoable?.gone === undefined) return;
      showSnackbar({
        message: undoable.gone,
        action: { label: now.undoLabel, onPress: () => undoFromMessage(undo) },
        undoMs,
      });
    },
    failedAway: (error) =>
      showSnackbar({ message: now.errorMessage(error), tone: "error" }),
    clock,
    undoMs,
    runsOut: () => !isScreenReaderOn(),
  });
  return {
    ...action,
    undoMs,
    drawn,
    press() {
      for (const other of pressed) {
        if (other !== action) other.endOffer();
      }
      pressed.add(action);
      action.press();
    },
    leave() {
      pressed.delete(action);
      action.leave();
    },
  };
}

/**
 * What an `ActionButton` does. The button belongs to one thing: where a list
 * uses its rows again for others, give it that thing's id as `key`. Its undo is
 * on offer for a while; with a screen reader on, until the next button is
 * pressed or the screen is left.
 */
export function useAction<T>(options: ActionOptions<T>): ButtonAction {
  const { t } = useTranslation("common");
  const commonMessage = useErrorMessage();
  const { errorMessage = commonMessage } = options;
  const drawn: Drawn<T> = {
    options,
    undoLabel: t("action.undo"),
    retryLabel: t("errors.retry"),
    errorMessage,
  };
  const [action] = useState(() => createButtonAction(drawn));
  useLayoutEffect(() => action.drawn(drawn));
  useEffect(() => action.leave, [action]);
  const navigation = useNavigation();
  useEffect(
    () => navigation.addListener("blur", action.endOffer),
    [navigation, action],
  );
  const view = useSyncExternalStore(action.subscribe, action.view);
  return {
    ...view,
    press: action.press,
    undoMs: action.undoMs,
    runsOut: !useScreenReader(),
    errorMessage,
  };
}
