import {
  Children,
  type ReactNode,
  type RefObject,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { useTranslation } from "react-i18next";
import { cn } from "../../lib/cn";
import { type HeldKey, useHeldDeletions } from "../../lib/held";
import { Button, rowButton } from "./button";
import { Ring } from "./ring";

const focusIn = (element: Element | null | undefined) =>
  element
    ?.querySelector<HTMLElement>("a[href], button")
    ?.focus({ preventScroll: true });

/** In the middle, clear of the bars at the edges of the screen. */
const bringIntoView = (element: Element) => {
  const { top, bottom } = element.getBoundingClientRect();
  if (top < 0 || bottom > window.innerHeight) {
    element.scrollIntoView({ block: "center" });
  }
};

/**
 * A row of a list, or while its deletion is `held` a slim one in its place
 * that says so in `label` and offers "Undo". From the moment the deletion is
 * sent the row is away, and comes back only when it is refused.
 */
export function HeldRow({
  held,
  label,
  as: Row = "li",
  className,
  slimClassName,
  children,
}: {
  held: HeldKey;
  label: string;
  as?: "li" | "div" | "tr";
  className?: string;
  /** For the slim row, such as the padding that `children` bring along. */
  slimClassName?: string;
  children: ReactNode;
}) {
  const { subscribe, keys, sending } = useHeldDeletions();
  const isHeld = useSyncExternalStore(subscribe, () => keys().has(held));
  const isSending = useSyncExternalStore(subscribe, () => sending().has(held));
  const state = isSending ? "gone" : isHeld ? "slim" : "whole";

  const row = useRef<HTMLElement | null>(null);
  const shown = useRef(state);
  const undoHadFocus = useRef(false);
  useLayoutEffect(() => {
    if (shown.current === state) return;
    shown.current = state;
    const element = row.current;
    if (!element) return;
    if (state === "slim") {
      // What was pressed is gone and has left the focus to the page or to the
      // dialog around the row. Anywhere else it is not ours to take.
      if (!document.activeElement?.contains(element)) return;
      focusIn(element);
      // What was pressed can stand far from the row, such as in a panel below.
      bringIntoView(element);
    } else if (undoHadFocus.current) {
      focusIn(
        state === "whole"
          ? element
          : (element.nextElementSibling ?? element.previousElementSibling),
      );
    }
  }, [state]);

  const slim = state === "slim" && (
    <div
      className={cn(
        "flex min-h-11 w-full items-center justify-between gap-3",
        slimClassName,
      )}
    >
      <span
        role="status"
        className="min-w-0 break-words text-ink-muted text-sm leading-5 motion-safe:animate-word-in"
      >
        {label}
      </span>
      <Undo held={held} label={label} hadFocus={undoHadFocus} />
    </div>
  );

  return (
    <Row
      ref={(element: HTMLElement | null) => {
        row.current = element;
      }}
      hidden={state === "gone"}
      className={className}
    >
      {state === "whole" ? (
        children
      ) : Row === "tr" ? (
        <td colSpan={Children.toArray(children).length}>{slim}</td>
      ) : (
        slim
      )}
    </Row>
  );
}

function Undo({
  held,
  label,
  hadFocus,
}: {
  held: HeldKey;
  label: string;
  /** Set when the button goes: whether the focus went with it. */
  hadFocus: RefObject<boolean>;
}) {
  const { t } = useTranslation("common");
  const { undo, msLeft } = useHeldDeletions();
  const button = useRef<HTMLButtonElement>(null);
  // Less than the full time after coming back to the page.
  const [ms] = useState(() => msLeft(held));
  useLayoutEffect(
    () => () => {
      hadFocus.current = button.current === document.activeElement;
    },
    [hadFocus],
  );

  return (
    <Button
      ref={button}
      variant="ghost"
      aria-label={t("action.about", { word: t("action.undo"), about: label })}
      onClick={(event) => {
        // Safari does not focus a button that is clicked.
        event.currentTarget.focus();
        undo(held);
      }}
      className={cn(rowButton, "shrink-0")}
    >
      <Ring phase="undo" ms={ms} />
      {t("action.undo")}
    </Button>
  );
}
