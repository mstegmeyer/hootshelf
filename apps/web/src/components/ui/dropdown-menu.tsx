import { DropdownMenu as Primitive } from "radix-ui";
import type { ComponentProps } from "react";
import { cn } from "../../lib/cn";
import { leaves } from "./leaves";

export const DropdownMenu = Primitive.Root;
export const DropdownMenuTrigger = Primitive.Trigger;
export const DropdownMenuRadioGroup = Primitive.RadioGroup;

const itemClass =
  "flex min-h-[42px] cursor-pointer select-none items-center gap-[11px] rounded-control px-3 py-1 font-medium text-ink no-underline outline-none data-[highlighted]:bg-raised data-[highlighted]:text-ink touch:min-h-11";

export function DropdownMenuContent({
  className,
  ...props
}: ComponentProps<typeof Primitive.Content>) {
  return (
    <Primitive.Portal>
      <Primitive.Content
        ref={leaves}
        sideOffset={6}
        collisionPadding={8}
        className={cn(
          // Over a message, which would take the press meant for an entry.
          "z-[70] max-h-(--radix-dropdown-menu-content-available-height) origin-(--radix-dropdown-menu-content-transform-origin) animate-menu-in data-leaving:animate-window-out min-w-52 overflow-y-auto rounded-[18px] bg-surface p-[7px] shadow-float forced-colors:border",
          className,
        )}
        {...props}
      />
    </Primitive.Portal>
  );
}

export function DropdownMenuItem({
  className,
  ...props
}: ComponentProps<typeof Primitive.Item>) {
  return <Primitive.Item className={cn(itemClass, className)} {...props} />;
}

export function DropdownMenuRadioItem({
  className,
  children,
  ...props
}: ComponentProps<typeof Primitive.RadioItem>) {
  return (
    <Primitive.RadioItem
      className={cn(itemClass, "relative pl-8", className)}
      {...props}
    >
      <Primitive.ItemIndicator className="absolute left-3.5 size-1.5 rounded-full bg-accent" />
      {children}
    </Primitive.RadioItem>
  );
}

export function DropdownMenuLabel(
  props: ComponentProps<typeof Primitive.Label>,
) {
  return (
    <Primitive.Label
      className="px-3 pt-2 pb-1 font-semibold text-ink-muted text-xs"
      {...props}
    />
  );
}

export function DropdownMenuSeparator() {
  return <Primitive.Separator className="mx-2.5 my-1.5 h-px bg-border" />;
}
