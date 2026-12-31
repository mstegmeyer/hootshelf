import type { ActionPhase } from "@hootshelf/core";

export type ActionWord = "idle" | "done" | "undo" | "undone" | "retry";

/**
 * The word on a button in this phase, `before` being the one so far. While
 * something is under way that one stays, as the phase does not tell whether
 * the action, its undo or a second try was pressed.
 */
export function actionWord(phase: ActionPhase, before: ActionWord): ActionWord {
  if (phase === "pressed" || phase === "working") return before;
  return phase === "failed" ? "retry" : phase;
}
