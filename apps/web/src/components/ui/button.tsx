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
    "inline-flex h-10 cursor-pointer items-center justify-center gap-2 rounded-lg px-4 text-sm no-underline disabled:cursor-default disabled:opacity-60 aria-busy:cursor-progress",
    press,
  ],
  {
    variants: {
      variant: {
        primary:
          "bg-accent font-semibold text-on-accent hover:bg-accent-hover hover:text-on-accent active:bg-accent-hover",
        secondary:
          "border border-control bg-surface font-medium text-ink hover:bg-ground hover:text-ink active:bg-ground",
        ghost:
          "font-medium text-ink hover:bg-sidebar hover:text-ink active:bg-sidebar",
        danger:
          "px-0 font-semibold text-danger hover:underline active:text-danger/80",
        dangerSolid:
          "bg-danger font-semibold text-on-accent hover:bg-danger/90 hover:text-on-accent active:bg-danger/90",
      },
    },
    defaultVariants: { variant: "primary" },
  },
);

/** The smaller buttons in a row of the book page's lists. */
export const rowButton =
  "h-11 rounded-[10px] px-3.5 text-[15px] md:h-9 md:rounded-lg md:text-sm";

const ringDelay = {
  "--ring-delay": `${actionTimes.spinner}ms`,
} as CSSProperties;

/**
 * While it is `pending`, a button keeps its focus and its width and does
 * nothing, also for Enter in its form. If that takes a moment, a ring shows in
 * place of its icon, or of its text when it has none. A `blocked` button keeps
 * its focus and does nothing either, such as while another one saves, and dims
 * after the same moment.
 */
export function Button({
  className,
  variant,
  type = "button",
  pending,
  blocked,
  children,
  ...props
}: ComponentProps<"button"> &
  VariantProps<typeof buttonVariants> & {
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
        buttonVariants({ variant }),
        pending
          ? "group/pending animate-text-out has-[>svg]:animate-none [&>svg]:animate-icon-out"
          : blocked &&
              "cursor-default opacity-60 [transition:opacity_var(--d-quick)_var(--ring-delay)]",
        className,
      )}
      {...props}
      {...still}
    >
      {pending && (
        // Takes no room, the gap to an icon included: 20 px of ring, 8 px of gap.
        <span className="absolute inset-0 flex animate-ring-in items-center justify-center group-has-[>svg]/pending:static group-has-[>svg]/pending:-mr-6.5 group-has-[>svg]/pending:-ml-0.5">
          <Ring phase="working" />
        </span>
      )}
      {children}
    </button>
  );
}
