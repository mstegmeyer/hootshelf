import { X } from "lucide-react";
import { Dialog as Primitive } from "radix-ui";
import {
  type ComponentProps,
  type CSSProperties,
  createContext,
  type ReactNode,
  type RefObject,
  useCallback,
  useContext,
  useId,
  useRef,
  useState,
} from "react";
import { useTranslation } from "react-i18next";
import { cn } from "../../lib/cn";
import { pressedControl, pressedPoint } from "../../lib/pressed";
import { Button } from "./button";
import { leaves } from "./leaves";

const OpenContext = createContext(false);

export function Dialog({
  open,
  ...props
}: ComponentProps<typeof Primitive.Root> & { open: boolean }) {
  return (
    <OpenContext value={open}>
      <Primitive.Root open={open} {...props} />
    </OpenContext>
  );
}

export const DialogTrigger = Primitive.Trigger;
export const DialogClose = Primitive.Close;

// With `viewport-fit=cover` the page can run under the status bar and the
// home indicator, so every layout keeps clear of the safe areas.
const layouts = {
  center: "",
  /** At phone width, a sheet at the bottom of the screen. */
  sheet:
    "max-md:animate-sheet-in max-md:data-leaving:animate-sheet-out max-md:top-auto max-md:bottom-0 max-md:left-0 max-md:max-h-[calc(100dvh-max(48px,env(safe-area-inset-top)+16px))] max-md:w-full max-md:max-w-none max-md:translate-x-0 max-md:translate-y-0 max-md:rounded-b-none max-md:px-5 max-md:pb-[max(32px,env(safe-area-inset-bottom))]",
  /**
   * At phone width, the whole screen. The status bar's strip is a border: it
   * lies outside the scrolling area, so nothing scrolls underneath.
   */
  screen:
    "max-sm:inset-0 max-sm:h-dvh max-sm:max-h-none max-sm:w-full max-sm:translate-x-0 max-sm:translate-y-0 max-sm:rounded-none max-sm:border-surface max-sm:border-t-[length:env(safe-area-inset-top)] max-sm:px-4 max-sm:pb-[max(24px,env(safe-area-inset-bottom))]",
  /**
   * At the top of the window, so that it does not move while what is in it
   * grows; at phone width a tall sheet, which stands on the soft keyboard.
   */
  top: "top-[12dvh] max-h-[calc(100dvh-12dvh-16px)] max-w-[680px] translate-y-0 gap-0 overflow-hidden p-0 max-md:animate-sheet-in max-md:data-leaving:animate-sheet-out max-md:top-auto max-md:bottom-(--keyboard,0px) max-md:left-0 max-md:h-[min(88dvh,calc(100dvh-var(--keyboard,0px)-8px))] max-md:max-h-none max-md:w-full max-md:max-w-none max-md:translate-x-0 max-md:rounded-b-none max-md:pb-[env(safe-area-inset-bottom)]",
};

/**
 * Lets a window grow from what was pressed, and go back there. The point is
 * counted from what stays when the window's height changes: its middle, which
 * is the middle of the screen, or its top for one that stands at the top.
 */
function growFromPressed(window: HTMLElement | null, standsAtTop: boolean) {
  const from = pressedPoint();
  if (window && from) {
    const y = standsAtTop
      ? `${from.y - window.offsetTop}px`
      : `calc(50% + ${from.y - innerHeight / 2}px)`;
    window.style.transformOrigin = `calc(50% + ${from.x - innerWidth / 2}px) ${y}`;
  }
  return leaves(window);
}

/** Not a menu's row that has gone, nor a button of a window that is leaving. */
const canTakeFocus = (
  element: Element | null | undefined,
): element is HTMLElement =>
  element instanceof HTMLElement &&
  element !== document.body &&
  element.isConnected &&
  !element.closest("[inert]");

export function DialogContent({
  title,
  layout = "center",
  describedBy,
  initialFocus,
  dirty = false,
  returnFocus,
  closeFocus,
  bare = false,
  className,
  style,
  children,
}: {
  title: string;
  layout?: keyof typeof layouts;
  /**
   * The `id` of the text that describes the dialog, read out after its title.
   * A confirmation gives its warning.
   */
  describedBy?: string;
  /**
   * The field that takes the cursor when the dialog opens. Unlike a field's
   * `autoFocus` it also holds in a dialog opened from another one, whose
   * focus trap would otherwise take the cursor back.
   */
  initialFocus?: RefObject<HTMLElement | null>;
  /**
   * The dialog holds input that closing would throw away. Closing it with
   * the X, Escape or a click outside then asks "Discard what you typed?"
   * first.
   */
  dirty?: boolean;
  /**
   * Where focus goes when the dialog closes and it has no element to give it
   * back to: one that opens from the address (a link followed, a page
   * loaded) was opened from nothing, so focus would fall to the page's body.
   */
  returnFocus?: () => HTMLElement | null | undefined;
  /**
   * What takes focus when the dialog closes, instead of the element that
   * opened it: what the dialog made, such as a new row in a list.
   */
  closeFocus?: () => HTMLElement | null | undefined;
  /** No title in sight, and the close button lies over what comes first. */
  bare?: boolean;
  className?: string;
  style?: CSSProperties;
  children: ReactNode;
}) {
  const { t } = useTranslation("common");
  const closeButton = useRef<HTMLButtonElement>(null);
  const discarding = useRef(false);
  const opener = useRef<{ focused: Element | null; pressed: Element | null }>({
    focused: null,
    pressed: null,
  });
  // Always the same, else `leaves` would run at every render.
  const attach = useCallback(
    (window: HTMLElement | null) => {
      opener.current = { focused: null, pressed: pressedControl() };
      return growFromPressed(window, layout === "top");
    },
    [layout],
  );
  const [confirming, setConfirming] = useState(false);
  const isOpen = useContext(OpenContext);
  const discard = () => {
    discarding.current = true;
    setConfirming(false);
    closeButton.current?.click();
    discarding.current = false;
  };
  // Radix would draw it once more before it goes, with what is emptied by then.
  if (!isOpen) return null;
  return (
    <Primitive.Portal>
      <Primitive.Overlay
        ref={leaves}
        className="fixed inset-0 z-50 animate-scrim-in bg-scrim/46 data-leaving:animate-scrim-out"
      />
      <Primitive.Content
        ref={attach}
        aria-describedby={describedBy}
        onEscapeKeyDown={(event) => {
          const target = event.target;
          // A dialog opened from this one has focus a few milliseconds before
          // Radix hands Escape on to it. Until then Escape still arrives here,
          // where it would close this dialog and lose what was entered.
          const focusedClose =
            target instanceof HTMLElement &&
            target
              .closest('[role="dialog"]')
              ?.querySelector<HTMLElement>("[data-dialog-close]");
          if (focusedClose && focusedClose !== closeButton.current) {
            event.preventDefault();
            focusedClose.click();
            return;
          }
          // Radix hears Escape before the field does: an open list (a
          // combobox) closes first, and a second Escape closes the dialog.
          // A field that takes Escape for itself, such as a date to be given up.
          if (
            target instanceof HTMLElement &&
            target.hasAttribute("data-keeps-escape")
          ) {
            event.preventDefault();
            return;
          }
          if (
            target instanceof HTMLElement &&
            target.getAttribute("role") === "combobox" &&
            target.getAttribute("aria-expanded") === "true" &&
            !target.hasAttribute("data-closes-dialog")
          ) {
            event.preventDefault();
            return;
          }
          // A field with something in it that Escape empties first.
          if (
            target instanceof HTMLElement &&
            target.hasAttribute("data-keeps-escape")
          ) {
            event.preventDefault();
            return;
          }
          if (dirty) {
            event.preventDefault();
            setConfirming(true);
          }
        }}
        onPointerDownOutside={(event) => {
          if (!dirty) return;
          event.preventDefault();
          setConfirming(true);
        }}
        onFocusOutside={(event) => {
          if (dirty) event.preventDefault();
        }}
        // Not called when a field with `autoFocus` has the focus already.
        onOpenAutoFocus={(event) => {
          const focused = document.activeElement;
          const { pressed } = opener.current;
          // Safari focuses not the button that is clicked, but the page around it.
          const isAround = pressed && focused?.contains(pressed);
          opener.current.focused = isAround ? pressed : focused;
          if (!initialFocus?.current) return;
          event.preventDefault();
          initialFocus.current.focus();
        }}
        onCloseAutoFocus={(event) => {
          // Radix gives the focus back only to a `DialogTrigger`.
          const { focused, pressed } = opener.current;
          const target =
            closeFocus?.() ??
            [focused, returnFocus?.(), pressed].find(canTakeFocus);
          if (!target) return;
          event.preventDefault();
          target.focus();
        }}
        className={cn(
          "fixed top-1/2 left-1/2 z-50 flex animate-window-in data-leaving:animate-window-out max-h-[calc(100dvh-2*max(16px,env(safe-area-inset-top),env(safe-area-inset-bottom)))] w-[calc(100vw-32px)] max-w-[500px] -translate-x-1/2 -translate-y-1/2 flex-col gap-5 overflow-y-auto rounded-panel bg-surface p-6 shadow-float forced-colors:border",
          layouts[layout],
          className,
        )}
        style={style}
      >
        <div
          className={cn(
            "flex items-center justify-between gap-4",
            bare && "absolute top-3 right-3 z-10",
          )}
        >
          <Primitive.Title
            className={cn(
              "min-w-0 break-words font-[560] font-serif text-[1.4375rem] leading-[1.2]",
              bare && "sr-only",
            )}
          >
            {title}
          </Primitive.Title>
          <Primitive.Close
            ref={closeButton}
            data-dialog-close
            aria-label={t("form.close")}
            onClick={(event) => {
              // Radix skips closing when the click is prevented.
              if (dirty && !discarding.current) {
                event.preventDefault();
                setConfirming(true);
              }
            }}
            className="-my-1 -mr-2 flex size-[42px] touch:size-11 shrink-0 cursor-pointer items-center justify-center rounded-full text-ink hover:bg-raised"
          >
            <X aria-hidden size={20} />
          </Primitive.Close>
        </div>
        {children}
        {dirty && (
          <DiscardQuestion
            open={confirming}
            onKeep={() => setConfirming(false)}
            onDiscard={discard}
          />
        )}
      </Primitive.Content>
    </Primitive.Portal>
  );
}

export function DiscardQuestion({
  open,
  onKeep,
  onDiscard,
}: {
  open: boolean;
  onKeep: () => void;
  onDiscard: () => void;
}) {
  const { t } = useTranslation("common");
  const text = useId();
  const keep = useRef<HTMLButtonElement>(null);
  return (
    <Dialog open={open} onOpenChange={(next) => !next && onKeep()}>
      <DialogContent
        title={t("discard.title")}
        describedBy={text}
        initialFocus={keep}
      >
        <p id={text} className="text-ink-nav text-sm leading-5">
          {t("discard.text")}
        </p>
        <DialogFooter>
          <DialogClose asChild>
            <Button ref={keep}>{t("discard.keep")}</Button>
          </DialogClose>
          <Button variant="danger" onClick={onDiscard}>
            {t("discard.confirm")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/**
 * A dialog's buttons, given in reading order with the main action first. On
 * phones they stack at full width with the main action on top; from `md` on
 * they sit in a row on the right with the main action rightmost.
 */
export function DialogFooter({
  className,
  children,
}: {
  className?: string;
  children: ReactNode;
}) {
  return (
    <div
      className={cn(
        "flex flex-col gap-2 max-md:*:h-[52px] max-md:*:text-base md:flex-row-reverse md:flex-wrap md:justify-start",
        className,
      )}
    >
      {children}
    </div>
  );
}
