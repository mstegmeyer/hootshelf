import { type ReactNode, useId } from "react";
import { cn } from "../../lib/cn";

export function Section({
  title,
  intro,
  anchor,
  action,
  className,
  children,
}: {
  title: string;
  intro?: string;
  /** The section's `id`, for links to it. */
  anchor?: string;
  /** Beside the title. */
  action?: ReactNode;
  className?: string;
  children: ReactNode;
}) {
  const id = useId();
  return (
    <section
      id={anchor}
      aria-labelledby={id}
      className={cn(
        "flex scroll-mt-6 flex-col gap-4 rounded-xl border border-border bg-surface p-5",
        className,
      )}
    >
      <div className="flex flex-col gap-1">
        <div className="flex items-baseline justify-between gap-3">
          <h2
            id={id}
            className="font-semibold font-serif text-[22px] leading-7"
          >
            {title}
          </h2>
          {action}
        </div>
        {intro && <p className="text-ink-muted text-sm">{intro}</p>}
      </div>
      {children}
    </section>
  );
}
