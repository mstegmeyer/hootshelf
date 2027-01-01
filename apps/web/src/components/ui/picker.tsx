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
import { fieldClass, labelClass } from "./field";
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
  popoverClassName,
  closeFocus,
  children,
}: {
  title: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  trigger: ReactElement;
  align?: "start" | "end";
  sheetClassName?: string;
  popoverClassName?: string;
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
          // Over a message, which would take the press meant for a row.
          className={cn("z-[70]", sheetClassName ?? "gap-3")}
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
          sideOffset={0}
          collisionPadding={8}
          onCloseAutoFocus={(event) => {
            const next = closeFocus?.();
            if (!next) return;
            event.preventDefault();
            next.focus();
          }}
          className={cn(
            "z-[70] flex max-h-[min(26rem,var(--radix-popover-content-available-height))] origin-(--radix-popover-content-transform-origin) animate-menu-in data-leaving:animate-window-out w-72 min-w-(--radix-popover-trigger-width) max-w-[calc(100vw-16px)] flex-col gap-2 rounded-[18px] bg-surface p-[7px] shadow-float forced-colors:border",
            popoverClassName,
          )}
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
        <label htmlFor={id} className={labelClass}>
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
            className={cn(
              fieldClass,
              "flex min-h-[46px] w-full min-w-0 cursor-pointer items-center gap-1 py-0.5 pr-2.5 pl-3.5 text-left disabled:cursor-default",
            )}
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
