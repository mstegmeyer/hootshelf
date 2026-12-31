import { Switch as Primitive } from "radix-ui";
import type { ComponentProps } from "react";
import { cn } from "../../lib/cn";
import { ringDelay } from "./button";
import { Ring } from "./ring";

/**
 * While it is `pending`, it keeps its focus and does nothing, and a ring shows
 * on its thumb if that takes a moment. Give it the wished state meanwhile.
 */
export function Switch({
  className,
  pending,
  onCheckedChange,
  ...props
}: ComponentProps<typeof Primitive.Root> & { pending?: boolean }) {
  return (
    <Primitive.Root
      className={cn(
        "relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full bg-border-strong transition-colors data-[state=checked]:bg-accent disabled:cursor-default disabled:opacity-50 aria-busy:cursor-progress",
        className,
      )}
      {...props}
      aria-busy={pending || undefined}
      aria-disabled={pending || undefined}
      onCheckedChange={(checked) => {
        if (!pending) onCheckedChange?.(checked);
      }}
    >
      <Primitive.Thumb className="flex size-5 translate-x-0.5 items-center justify-center rounded-full bg-surface text-ink shadow-xs transition-transform duration-(--d-snap) ease-snap data-[state=checked]:translate-x-[22px]">
        {pending && (
          <span className="flex scale-70 animate-ring-in" style={ringDelay}>
            <Ring phase="working" />
          </span>
        )}
      </Primitive.Thumb>
    </Primitive.Root>
  );
}
