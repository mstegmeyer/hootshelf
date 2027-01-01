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

const controls = "a[href], button:not(:disabled)";

const focusIn = (element: Element) =>
  element.querySelector<HTMLElement>(controls)?.focus({ preventScroll: true });

/**
 * For a row that is away or about to go: the next row, or the one before, or
 * without any what comes after the list, or before it.
 */
export const controlBeside = (row: Element) => {
  const place = row.closest("[role=dialog], main") ?? document;
  const all = [...place.querySelectorAll<HTMLElement>(controls)].filter(
    (control) => control.checkVisibility() && !row.contains(control),
  );
  const isAfter = (control: Element) =>
    row.compareDocumentPosition(control) & Node.DOCUMENT_POSITION_FOLLOWING;
  const after = all.filter(isAfter);
  const before = all.filter((control) => !isAfter(control)).reverse();
  const isInList = (control: Element) => row.parentElement?.contains(control);
  return after.find(isInList) ?? before.find(isInList) ?? after[0] ?? before[0];
};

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
  focusAfter,
  children,
}: {
  held: HeldKey;
  label: string;
  /** As a "tr", its cells have to be direct children, which are counted. */
  as?: "li" | "div" | "tr";
  className?: string;
  /** For the slim row, such as the padding that `children` bring along. */
  slimClassName?: string;
  /**
   * Takes the focus from "Undo", in place of the row's first control. Null is
   * for the next row once this one is away.
   */
  focusAfter?: () => HTMLElement | null;
  children: ReactNode;
}) {
  const { subscribe, keys, sending, announce } = useHeldDeletions();
  const isHeld = useSyncExternalStore(subscribe, () => keys().has(held));
  const isSending = useSyncExternalStore(subscribe, () => sending().has(held));
  const state = isSending ? "gone" : isHeld ? "slim" : "whole";

  const row = useRef<HTMLElement | null>(null);
  const shown = useRef(state);
  const undoHadFocus = useRef(false);
  const focusLeftOn = useRef<Element | null>(null);
  useLayoutEffect(() => {
    if (shown.current === state) return;
    shown.current = state;
    const element = row.current;
    if (!element) return;
    // What had the focus is gone and has left it to the page or to the dialog
    // around the row. Anywhere else it is not ours to take.
    const isFocusFree = document.activeElement?.contains(element);
    if (state === "slim") {
      // Another layout of the same list says it.
      if (!element.checkVisibility()) return;
      if (!isFocusFree) {
        announce(label);
        return;
      }
      // Reads out the label too, which is part of the button's name.
      focusIn(element);
      // What was pressed can stand far from the row, such as in a panel below.
      bringIntoView(element);
    } else if (!undoHadFocus.current) {
      return;
    } else if (state === "gone") {
      const next = focusAfter?.() ?? controlBeside(element);
      next?.focus({ preventScroll: true });
      focusLeftOn.current = document.activeElement;
    } else if (isFocusFree || document.activeElement === focusLeftOn.current) {
      if (focusAfter) focusAfter()?.focus({ preventScroll: true });
      else focusIn(element);
    }
  }, [state, label, announce, focusAfter]);

  const slim = state === "slim" && (
    <div
      className={cn(
        "flex min-h-11 w-full items-center justify-between gap-3",
        slimClassName,
      )}
    >
      <span className="min-w-0 break-words text-ink-muted text-sm leading-5 motion-safe:animate-word-in">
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
