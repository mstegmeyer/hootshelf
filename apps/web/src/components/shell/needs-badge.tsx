import { cn } from "../../lib/cn";

/** The number on Today; its link says it in words. */
export function NeedsBadge({
  count,
  className,
}: {
  count: number;
  className?: string;
}) {
  return (
    <span
      aria-hidden
      className={cn(
        "grid h-[22px] min-w-[22px] place-items-center rounded-full bg-amber px-1 font-bold text-[#3a2200] text-[13px] tabular-nums leading-none forced-colors:border",
        className,
      )}
    >
      {count}
    </span>
  );
}
