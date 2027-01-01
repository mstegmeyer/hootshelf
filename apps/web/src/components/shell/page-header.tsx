import type { ReactNode, Ref } from "react";
import { cn } from "../../lib/cn";
import { AccountMenu } from "./account-menu";

export function PageHeader({
  title,
  titleRef,
  titleName,
  subtitle,
  subtitlePending = false,
  actions,
}: {
  title: ReactNode;
  /** For a page that gives its heading the focus. */
  titleRef?: Ref<HTMLHeadingElement>;
  /** What the heading reads, where `title` holds a control named otherwise. */
  titleName?: string;
  subtitle?: ReactNode;
  /**
   * `subtitle` is a stand-in, about as long as the real one, and stays unseen.
   * It keeps the room free: controls that move during a click lose it.
   */
  subtitlePending?: boolean;
  actions?: ReactNode;
}) {
  return (
    <header className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div className="flex min-w-[min(14rem,100%)] flex-1 items-center justify-between gap-4">
        <div className="min-w-0">
          <h1
            ref={titleRef}
            aria-label={titleName}
            tabIndex={titleRef ? -1 : undefined}
            className="break-words font-serif text-page"
          >
            {title}
          </h1>
          {subtitle && (
            <p
              className={cn(
                "mt-1.5 text-ink-muted",
                subtitlePending && "invisible",
              )}
            >
              {subtitle}
            </p>
          )}
        </div>
        <div className="md:hidden">
          <AccountMenu variant="avatar" />
        </div>
      </div>
      {actions}
    </header>
  );
}

export function EmptyState({ children }: { children: ReactNode }) {
  return (
    <div className="rounded-card border border-border border-dashed bg-surface px-6 py-16 text-center text-ink-muted text-sm">
      {children}
    </div>
  );
}
