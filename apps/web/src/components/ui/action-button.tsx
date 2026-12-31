import type { ActionPhase } from "@hootshelf/core";
import { CircleAlert } from "lucide-react";
import type { ComponentProps, ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { cn } from "../../lib/cn";
import { useErrorMessage } from "../../lib/use-error-message";
import { Button } from "./button";
import { FormError } from "./field";
import { Ring } from "./ring";
import type { Action } from "./use-action";

type Face = Exclude<ActionPhase, "pressed" | "working">;

/**
 * A button that says how it went and then offers to take it back. All its
 * words lie on top of each other, so from the start it is as wide as the
 * longest and never moves what stands beside it. After a failure it only says
 * "Try again": the page has to put an `ActionReason` beside or under it, which
 * shows the reason and is all that a screen reader says about the failure.
 */
export function ActionButton({
  action,
  icon,
  words,
  variant,
  className,
  about,
}: {
  action: Action;
  icon?: ReactNode;
  words: { idle: string; done: string };
  variant?: ComponentProps<typeof Button>["variant"];
  className?: string;
  /** The thing it acts on, such as a book's title, for one of several alike. */
  about?: string;
}) {
  const { t } = useTranslation("common");
  const { phase, undoMs } = action;
  const isUnderWay = phase === "pressed" || phase === "working";
  const shown: Face = isUnderWay ? "idle" : phase;
  const isOver = shown === "done" || shown === "undone";

  const word: Record<Face, string> = {
    idle: words.idle,
    done: words.done,
    undo: t("action.undo"),
    undone: t("action.undone"),
    failed: t("errors.retry"),
  };
  const spoken = about
    ? t("action.about", { word: word[shown], about })
    : word[shown];
  const workingRing = phase === "working" && (
    <span className="absolute flex animate-ring-in">
      <Ring phase="working" />
    </span>
  );
  const symbol: Record<Face, ReactNode> = {
    idle: icon && (workingRing || icon),
    done: <Ring phase="done" />,
    undo: <Ring phase="undo" ms={undoMs} />,
    undone: <Ring phase="done" />,
    failed: (
      <CircleAlert aria-hidden size={20} className="motion-safe:animate-pop" />
    ),
  };
  const faces: Face[] = undoMs
    ? ["idle", "done", "undo", "undone", "failed"]
    : ["idle", "done", "failed"];
  return (
    <>
      <Button
        variant={variant}
        aria-label={about && spoken}
        aria-busy={isUnderWay || undefined}
        aria-disabled={isUnderWay || isOver || undefined}
        onClick={action.press}
        className={cn(
          // Taller when its words need a second line in a narrow place.
          "min-h-fit py-0.5",
          phase === "pressed" && "motion-safe:scale-97",
          className,
          phase === "failed" &&
            "border-danger bg-danger/15 text-danger hover:bg-danger/20 hover:text-danger active:bg-danger/20 motion-safe:animate-nudge",
        )}
      >
        <span className="grid leading-4">
          {faces.map((face) => {
            const isShown = face === shown;
            const ringOverWord = face === "idle" && !icon && workingRing;
            return (
              <span
                key={face}
                aria-hidden={!isShown || undefined}
                className={cn(
                  "col-start-1 row-start-1 flex items-center justify-center gap-2",
                  !isShown && "invisible",
                )}
              >
                {symbol[face] && (
                  <span className="flex size-5 shrink-0 items-center justify-center">
                    {isShown && symbol[face]}
                  </span>
                )}
                {ringOverWord}
                <span
                  className={cn(
                    isShown && "transition-opacity duration-(--d-quick)",
                    isShown && face !== "idle" && "motion-safe:animate-word-in",
                    (!isShown || ringOverWord) && "opacity-0",
                  )}
                >
                  {word[face]}
                </span>
              </span>
            );
          })}
        </span>
      </Button>
      <span role="status" className="sr-only">
        {isOver && spoken}
      </span>
    </>
  );
}

/** Why it failed, for the place under or beside the button. */
export function ActionReason({ action }: { action: Action }) {
  const commonMessage = useErrorMessage();
  const { error, errorMessage = commonMessage } = action;
  return <FormError>{error && errorMessage(error)}</FormError>;
}
