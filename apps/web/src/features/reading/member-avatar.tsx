import { cn } from "../../lib/cn";

export function MemberAvatar({ name, own }: { name: string; own: boolean }) {
  return (
    <span
      aria-hidden
      className={cn(
        "flex size-7 shrink-0 items-center justify-center rounded-full font-semibold text-xs",
        own ? "bg-ink text-on-ink" : "bg-accent-tint text-accent-hover",
      )}
    >
      {name.charAt(0).toUpperCase()}
    </span>
  );
}
