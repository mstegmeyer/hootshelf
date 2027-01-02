import {
  type ComponentProps,
  type KeyboardEvent,
  type MouseEvent,
  useId,
} from "react";
import { cn } from "../../lib/cn";
import { fieldClass, labelClass } from "./field";

const selectClass = cn(
  fieldClass,
  // The browser's own arrow sticks to the edge.
  "h-[46px] min-h-fit min-w-0 appearance-none bg-[image:var(--chevron)] bg-[position:right_12px_center] bg-no-repeat pr-9 pl-3.5 aria-disabled:border-border aria-disabled:bg-raised aria-disabled:text-ink-muted",
);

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
      <label htmlFor={id} className={labelClass}>
        {label}
      </label>
      <Select id={id} {...props} />
    </div>
  );
}
