import { CircleAlert, X } from "lucide-react";
import { Toast as Primitive } from "radix-ui";
import {
  createContext,
  type ReactNode,
  type Ref,
  useCallback,
  useContext,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { useTranslation } from "react-i18next";
import { cn } from "../../lib/cn";
import { leaves } from "./leaves";
import { Ring } from "./ring";

export type ToastOptions = {
  message: string;
  /** Buttons in the toast, such as "Rate"; clicking one also closes the toast. */
  actions?: { label: string; onClick: () => void }[];
  /** "Undo" with a ring that runs out over `ms`. The toast goes with it, also under the pointer. */
  undo?: { ms: number; onClick: () => void };
  /** Something failed, which must not look like a success. */
  tone?: "error";
  /** In milliseconds; 6 s by default. */
  duration?: number;
};

type Shown = ToastOptions & { id: number };

const ToastContext = createContext<
  ((toast: ToastOptions) => () => void) | null
>(null);

/**
 * Shows a short confirmation at the bottom of the screen:
 * `toast({ message, actions?, undo?, tone?, duration? })`, and returns how to
 * close it early. A new toast replaces the one shown. Works from anywhere
 * inside `ToastProvider`, also after the calling component has gone, such as a
 * dialog that closed.
 */
export function useToast() {
  const toast = useContext(ToastContext);
  if (!toast) throw new Error("useToast needs a ToastProvider");
  return toast;
}

const actionClass =
  "min-h-10 shrink-0 cursor-pointer rounded-round px-3.5 font-semibold text-accent-on-ink hover:bg-on-ink/10 forced-colors:border";

let nextId = 0;

/** Holds the one toast shown; place `ToastViewport` somewhere inside. */
export function ToastProvider({ children }: { children: ReactNode }) {
  const { t } = useTranslation();
  const [shown, setShown] = useState<Shown | null>(null);
  const close = useCallback((id: number) => {
    setShown((current) => (current?.id === id ? null : current));
  }, []);
  const toast = useCallback(
    (options: ToastOptions) => {
      nextId += 1;
      const id = nextId;
      setShown({ ...options, id });
      if (options.undo) setTimeout(() => close(id), options.undo.ms);
      return () => close(id);
    },
    [close],
  );

  const actionLook = cn(actionClass, shown?.tone === "error" && "text-on-ink");
  return (
    <ToastContext.Provider value={toast}>
      <Primitive.Provider
        duration={6000}
        swipeDirection="down"
        label={t("toast.label")}
      >
        {children}
        {shown && (
          <Primitive.Root
            key={shown.id}
            ref={leaves}
            // Radix would wait while the pointer is on it, which the undo does not.
            duration={shown.undo ? Number.POSITIVE_INFINITY : shown.duration}
            onOpenChange={(open) => {
              if (!open) close(shown.id);
            }}
            // Radix would switch clicks off under a window opened after it,
            // which the message stands above.
            style={{ pointerEvents: "auto" }}
            className={cn(
              // The buttons go under the message when they leave it too little room.
              "pointer-events-auto flex min-h-[52px] w-full flex-wrap items-center gap-x-2 rounded-panel bg-ink py-1.5 pr-2 pl-[18px] font-medium text-on-ink text-sm leading-5 shadow-float forced-colors:border [--focus:var(--color-on-ink)]",
              "data-[swipe=move]:translate-y-[var(--radix-toast-swipe-move-y)] data-[swipe=cancel]:translate-y-0 data-[swipe=cancel]:transition-transform data-[swipe=cancel]:duration-(--d-snap) data-[swipe=cancel]:ease-snap",
              "animate-toast-in data-leaving:animate-toast-out data-leaving:data-[swipe=end]:animate-toast-swipe-out",
              shown.tone === "error" && "bg-danger",
            )}
          >
            {shown.tone === "error" && (
              <CircleAlert aria-hidden size={20} className="shrink-0" />
            )}
            <Primitive.Description className="min-w-0 flex-1 basis-40 py-1.5">
              {shown.message}
            </Primitive.Description>
            <div className="ml-auto flex shrink-0 items-center gap-1">
              {shown.actions?.map((action) => (
                <Primitive.Action
                  key={action.label}
                  altText={action.label}
                  onClick={action.onClick}
                  className={actionLook}
                >
                  {action.label}
                </Primitive.Action>
              ))}
              {shown.undo && (
                <Primitive.Action
                  altText={t("action.undo")}
                  onClick={shown.undo.onClick}
                  className={cn(actionLook, "flex items-center gap-2")}
                >
                  <Ring phase="undo" ms={shown.undo.ms} />
                  {t("action.undo")}
                </Primitive.Action>
              )}
              <CloseButton />
            </div>
          </Primitive.Root>
        )}
      </Primitive.Provider>
    </ToastContext.Provider>
  );
}

function CloseButton() {
  const { t } = useTranslation();
  const button = useRef<HTMLButtonElement>(null);
  // Where Radix puts the focus when it closes a toast itself, for one that is
  // closed early or replaced.
  useLayoutEffect(() => {
    const viewport = button.current?.closest("ol");
    return () => {
      if (viewport?.contains(document.activeElement)) viewport.focus();
    };
  }, []);

  return (
    <Primitive.Close
      ref={button}
      aria-label={t("toast.close")}
      className="flex size-10 shrink-0 cursor-pointer items-center justify-center rounded-full text-on-ink/80 hover:bg-on-ink/10 hover:text-on-ink"
    >
      <X aria-hidden size={18} />
    </Primitive.Close>
  );
}

/** Where toasts appear: at the bottom centre, above what stands there. */
export function ToastViewport({
  ref,
  className,
}: {
  ref?: Ref<HTMLOListElement>;
  className?: string;
}) {
  const { t } = useTranslation();
  return (
    <Primitive.Viewport
      ref={ref}
      label={t("toast.region")}
      className={cn(
        // One that leaves and the next one share a place.
        "width-before-scroll-bar pointer-events-none fixed inset-x-0 bottom-[calc(var(--dock)+var(--bar)+12px)] z-[60] grid grid-cols-[minmax(0,448px)] items-end justify-center px-4 outline-none *:[grid-area:1/1]",
        className,
      )}
    />
  );
}
