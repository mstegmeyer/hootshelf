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
        "relative inline-flex h-[29px] w-[48px] shrink-0 cursor-pointer items-center rounded-full border border-transparent bg-control transition-colors data-[state=checked]:bg-accent forced-colors:data-[state=checked]:bg-[Highlight] disabled:cursor-default disabled:opacity-50 aria-busy:cursor-progress",
        className,
      )}
      {...props}
      aria-busy={pending || undefined}
      aria-disabled={pending || undefined}
      onCheckedChange={(checked) => {
        if (!pending) onCheckedChange?.(checked);
      }}
    >
      <Primitive.Thumb className="flex size-[23px] translate-x-[2px] items-center justify-center rounded-full bg-white text-pine shadow-sm transition-transform duration-(--d-snap) ease-snap data-[state=checked]:translate-x-[21px] data-[state=checked]:bg-on-accent data-[state=checked]:text-accent forced-colors:bg-[ButtonText] forced-colors:text-[ButtonFace] forced-colors:data-[state=checked]:bg-[HighlightText] forced-colors:data-[state=checked]:text-[Highlight]">
        {pending && (
          <span className="flex scale-70 animate-ring-in" style={ringDelay}>
            <Ring phase="working" />
          </span>
        )}
      </Primitive.Thumb>
    </Primitive.Root>
  );
}
