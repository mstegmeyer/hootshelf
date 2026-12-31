import type { ActionView } from "@hootshelf/core";
import { useEffect, useState, useSyncExternalStore } from "react";
import { useTranslation } from "react-i18next";
import { useErrorMessage } from "../../lib/use-error-message";
import { type ActionOptions, createButtonAction } from "./button-action";
import { useToast } from "./toast";

export type Action = ActionView & {
  press(): void;
  /**
   * For a button that goes away while the hook stays: what `useAction` does
   * when both go. The button starts over the next time.
   */
  leave(): void;
  /** How long the undo is on offer, in milliseconds; missing when there is none. */
  undoMs?: number;
  errorMessage?(error: Error): string;
};

/**
 * What a button does and how that went, for an `ActionButton`. Whether there is
 * an `undo`, and for how long, is settled on the first render. When the button
 * goes away before the end, a message at the bottom takes over: `gone` with
 * "Undo", or the reason of a failure.
 */
export function useAction<T>(options: ActionOptions<T>): Action {
  const { t } = useTranslation("common");
  const commonMessage = useErrorMessage();
  const { errorMessage = commonMessage } = options;
  const given = {
    ...options,
    toast: useToast(),
    errorMessage,
    retryLabel: t("errors.retry"),
  };
  const [action] = useState(() => createButtonAction<T>(given));
  action.update(given);
  useEffect(() => action.leave, [action]);

  const view = useSyncExternalStore(action.subscribe, action.view);
  return {
    ...view,
    press: action.press,
    leave: action.leave,
    undoMs: action.undoMs,
    errorMessage,
  };
}
