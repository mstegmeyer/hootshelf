import { actionTimes } from "@hootshelf/core";
import { cva, type VariantProps } from "class-variance-authority";
import type { ComponentProps, CSSProperties, MouseEvent } from "react";
import { cn } from "../../lib/cn";
import { Ring } from "./ring";

// While it is pressed, `before` covers the edge that the smaller button leaves:
// the browser drops a click that is released beside what it was pressed on.
const press =
  "relative [transition:scale_var(--d-snap)_var(--ease-snap),background-color_var(--d-quick),color_var(--d-quick)] active:before:absolute active:before:inset-[-2%] motion-safe:active:not-disabled:not-aria-disabled:scale-97";

export const buttonVariants = cva(
  [
    // Words that need a second line make it higher, never stick out of it.
    "inline-flex min-h-fit cursor-pointer items-center justify-center gap-2 rounded-round font-semibold leading-tight no-underline disabled:cursor-default disabled:opacity-60",
    // Windows contrast mode takes every fill away.
    "forced-colors:border forced-colors:aria-pressed:border-3",
    press,
  ],
  {
    variants: {
      variant: {
        primary:
          "bg-accent text-on-accent hover:bg-accent-hover hover:text-on-accent active:bg-accent-hover",
        secondary:
          "bg-chip text-ink hover:bg-chip-hover hover:text-ink active:bg-chip-hover",
        ghost: "text-ink hover:bg-chip hover:text-ink active:bg-chip-hover",
        danger:
          "bg-danger-tint text-danger hover:bg-danger-tint-hover hover:text-danger active:bg-danger-tint-hover",
        /** On the room's colour. */
        glass:
          "bg-white/14 text-white hover:bg-white/22 hover:text-white active:bg-white/22",
      },
      size: {
        small:
          "h-[34px] px-[13px] py-1 text-[0.84375rem] touch:h-11 touch:px-3.5 touch:text-[0.9375rem]",
        usual: "h-[42px] px-[17px] py-1.5 text-[0.90625rem] touch:h-11",
        big: "h-[52px] px-6 py-2 text-base",
      },
    },
    defaultVariants: { variant: "primary", size: "usual" },
  },
);

/** For what shows with `animate-ring-in`: not before it takes a moment. */
export const ringDelay = {
  "--ring-delay": `${actionTimes.spinner}ms`,
} as CSSProperties;

/** For a `PlainButton` that starts with an icon of about 20 px and `gap-3`. */
export const ringOverRowIcon = "[--ring-end:-32px] [--ring-start:0px]";

/**
 * A button without a look of its own. While it is `pending`, it keeps its focus
 * and its width and does nothing, also for Enter in its form. If that takes a
 * moment, a ring shows in place of its icon, or of its text when it has none. A
 * `blocked` button keeps its focus and does nothing either, such as while
 * another one saves, and dims after the same moment.
 */
export function PlainButton({
  className,
  type = "button",
  pending,
  blocked,
  children,
  ...props
}: ComponentProps<"button"> & {
  pending?: boolean;
  blocked?: boolean;
}) {
  const still = (pending || blocked) && {
    "aria-busy": pending || undefined,
    "aria-disabled": true,
    onClick: (event: MouseEvent) => event.preventDefault(),
    style: { ...props.style, ...ringDelay },
  };
  return (
    <button
      type={type}
      className={cn(
        "relative aria-busy:cursor-progress",
        className,
        pending
          ? "group/pending animate-text-out has-[>svg]:animate-none [&>svg]:animate-icon-out"
          : blocked &&
              "cursor-default opacity-60 [transition:opacity_var(--d-quick)_var(--ring-delay)]",
      )}
      {...props}
      {...still}
    >
      {pending && (
        // Over an icon it takes no room, the gap included: 20 px of ring, and
        // unless the button says otherwise 16 px of icon and `gap-2`.
        <span className="absolute inset-0 flex animate-ring-in items-center justify-center group-has-[>svg]/pending:static group-has-[>svg]/pending:mr-[var(--ring-end,-26px)] group-has-[>svg]/pending:ml-[var(--ring-start,-2px)]">
          <Ring phase="working" />
        </span>
      )}
      {children}
    </button>
  );
}

export function Button({
  className,
  variant,
  size,
  ...props
}: ComponentProps<typeof PlainButton> & VariantProps<typeof buttonVariants>) {
  return (
    <PlainButton
      className={cn(buttonVariants({ variant, size }), className)}
      {...props}
    />
  );
}
