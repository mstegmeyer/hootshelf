import {
  type ComponentProps,
  type KeyboardEvent,
  type MouseEvent,
  useId,
} from "react";
import { cn } from "../../lib/cn";

const selectClass =
  "h-10 min-w-0 rounded-lg border border-control bg-surface px-3 text-ink text-sm disabled:border-border-strong disabled:bg-sidebar disabled:text-ink-muted aria-disabled:border-border-strong aria-disabled:bg-sidebar aria-disabled:text-ink-muted";

const opensList = [" ", "Enter", "ArrowUp", "ArrowDown"];

/**
 * A native select styled like the text fields. While it is `blocked` it keeps
 * its focus and its `value`, and its list stays shut.
 */
export function Select({
  className,
  blocked,
  ...props
}: ComponentProps<"select"> & { blocked?: boolean }) {
  const still = blocked && {
    "aria-disabled": true,
    onMouseDown: (event: MouseEvent) => event.preventDefault(),
    onKeyDown: (event: KeyboardEvent) => {
      if (opensList.includes(event.key)) event.preventDefault();
    },
    // Letters choose without the list, and phones may open it all the same.
    onChange: () => {},
  };
  return (
    <select className={cn(selectClass, className)} {...props} {...still} />
  );
}

export function SelectField({
  label,
  className,
  ...props
}: ComponentProps<"select"> & { label: string }) {
  const id = useId();
  return (
    <div className={cn("flex flex-col gap-1.5", className)}>
      <label htmlFor={id} className="font-semibold text-[13px] leading-[18px]">
        {label}
      </label>
      <Select id={id} {...props} />
    </div>
  );
}
