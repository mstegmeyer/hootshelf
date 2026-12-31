import { ChevronDown } from "lucide-react";
import { Popover } from "radix-ui";
import {
  type ReactElement,
  type ReactNode,
  type Ref,
  useId,
  useRef,
  useState,
} from "react";
import { cn } from "../../lib/cn";
import { useDesktop } from "../../lib/use-desktop";
import { Dialog, DialogContent, DialogTrigger } from "./dialog";
import { leaves } from "./leaves";

/**
 * What a picker opens: a popover under its trigger, at phone width a sheet at
 * the bottom of the screen. Both also work inside a dialog.
 */
export function PickerPopup({
  title,
  open,
  onOpenChange,
  trigger,
  align = "start",
  sheetClassName,
  closeFocus,
  children,
}: {
  title: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  trigger: ReactElement;
  align?: "start" | "end";
  sheetClassName?: string;
  /** What takes the focus instead of the trigger when the popup closes. */
  closeFocus?: () => HTMLElement | null | undefined;
  children: ReactNode;
}) {
  if (!useDesktop()) {
    return (
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogTrigger asChild>{trigger}</DialogTrigger>
        <DialogContent
          title={title}
          layout="sheet"
          className={sheetClassName ?? "gap-3"}
          closeFocus={closeFocus}
        >
          {children}
        </DialogContent>
      </Dialog>
    );
  }
  return (
    // Modal, so that the list takes the focus and the wheel from a dialog.
    <Popover.Root modal open={open} onOpenChange={onOpenChange}>
      <Popover.Trigger asChild>{trigger}</Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          ref={leaves}
          aria-label={title}
          align={align}
          sideOffset={6}
          collisionPadding={8}
          onCloseAutoFocus={(event) => {
            const next = closeFocus?.();
            if (!next) return;
            event.preventDefault();
            next.focus();
          }}
          className="z-50 flex max-h-[min(26rem,var(--radix-popover-content-available-height))] origin-(--radix-popover-content-transform-origin) animate-menu-in data-leaving:animate-window-out w-72 min-w-(--radix-popover-trigger-width) max-w-[calc(100vw-16px)] flex-col gap-2 rounded-xl border border-border bg-surface p-2 shadow-lg"
        >
          {children}
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}

/** A field that looks like the text fields and picks its value in a popup. */
export function PickerField({
  label,
  hideLabel = false,
  value,
  disabled,
  autoFocus,
  ref,
  className,
  closeFocus,
  children,
}: {
  label: string;
  /** The label is only read out: what stands beside the field says it. */
  hideLabel?: boolean;
  value: ReactNode;
  disabled?: boolean;
  autoFocus?: boolean;
  ref?: Ref<HTMLButtonElement>;
  className?: string;
  closeFocus?: () => HTMLElement | null | undefined;
  /** The popup's content; `close` is for after a choice. */
  children: (close: () => void) => ReactNode;
}) {
  const id = useId();
  const field = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const close = () => {
    setOpen(false);
    // As a native select does, so that the form counts a choice as input.
    field.current?.dispatchEvent(new Event("input", { bubbles: true }));
  };
  return (
    <div ref={field} className={cn("flex min-w-0 flex-col gap-1.5", className)}>
      {!hideLabel && (
        <label
          htmlFor={id}
          className="font-semibold text-[13px] leading-[18px]"
        >
          {label}
        </label>
      )}
      <PickerPopup
        title={label}
        open={open}
        onOpenChange={setOpen}
        closeFocus={closeFocus}
        sheetClassName="gap-3 max-md:h-[calc(100dvh-max(48px,env(safe-area-inset-top)+16px))]"
        trigger={
          <button
            ref={ref}
            id={id}
            type="button"
            disabled={disabled}
            // biome-ignore lint/a11y/noAutofocus: the caller asks for it where choosing is the dialog's purpose
            autoFocus={autoFocus}
            aria-label={hideLabel ? label : undefined}
            aria-describedby={`${id}-value`}
            className="flex min-h-10 w-full min-w-0 cursor-pointer items-center gap-1 rounded-lg border border-control bg-surface py-0.5 pr-1.5 pl-2.5 text-left text-ink text-sm disabled:cursor-default disabled:border-border-strong disabled:bg-sidebar disabled:text-ink-muted"
          >
            <span id={`${id}-value`} className="min-w-0 flex-1 truncate">
              {value}
            </span>
            <ChevronDown aria-hidden size={16} className="shrink-0" />
          </button>
        }
      >
        {children(close)}
      </PickerPopup>
    </div>
  );
}
