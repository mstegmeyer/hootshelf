import type { ReactNode } from "react";

/** The head of a page in the settings that is not made of sections. */
export function PartHeader({
  anchor,
  title,
  subtitle,
  actions,
}: {
  /** The head's `id`, for links to it. */
  anchor?: string;
  title: string;
  subtitle?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <header
      id={anchor}
      className="mt-6 mb-5 flex flex-wrap items-end justify-between gap-4"
    >
      <div className="min-w-[min(14rem,100%)] flex-1">
        <h2 className="break-words font-serif text-section">{title}</h2>
        {subtitle && <p className="mt-1.5 text-ink-muted">{subtitle}</p>}
      </div>
      {actions}
    </header>
  );
}
