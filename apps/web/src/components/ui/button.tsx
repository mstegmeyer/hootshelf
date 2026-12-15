import { cva, type VariantProps } from "class-variance-authority";
import type { ComponentProps } from "react";
import { cn } from "../../lib/cn";

export const buttonVariants = cva(
  "inline-flex h-10 cursor-pointer items-center justify-center gap-2 rounded-lg px-4 text-sm no-underline disabled:cursor-default disabled:opacity-60",
  {
    variants: {
      variant: {
        primary:
          "bg-accent font-semibold text-on-accent hover:bg-accent-hover hover:text-on-accent",
        secondary:
          "border border-control bg-surface font-medium text-ink hover:bg-ground hover:text-ink",
        ghost: "font-medium text-ink hover:bg-sidebar hover:text-ink",
        danger: "px-0 font-semibold text-danger hover:underline",
        dangerSolid:
          "bg-danger font-semibold text-on-accent hover:bg-danger/90 hover:text-on-accent",
      },
    },
    defaultVariants: { variant: "primary" },
  },
);

/** The smaller buttons in a row of the book page's lists. */
export const rowButton =
  "h-11 rounded-[10px] px-3.5 text-[15px] md:h-9 md:rounded-lg md:text-sm";

export function Button({
  className,
  variant,
  type = "button",
  ...props
}: ComponentProps<"button"> & VariantProps<typeof buttonVariants>) {
  return (
    <button
      type={type}
      className={cn(buttonVariants({ variant }), className)}
      {...props}
    />
  );
}
