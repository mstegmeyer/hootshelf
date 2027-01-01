import { type ReactNode, type Ref, useId } from "react";

/**
 * One part of a page in the settings: its heading and explanation in a column
 * of their own beside the rows, or above them where the page is narrow.
 */
export function Section({
  title,
  intro,
  anchor,
  action,
  headingRef,
  children,
}: {
  title: string;
  intro?: ReactNode;
  /** The section's `id`, for links to it. */
  anchor?: string;
  /** Under the explanation. */
  action?: ReactNode;
  children: ReactNode;
  /** For moving the focus to the heading. */
  headingRef?: Ref<HTMLHeadingElement>;
}) {
  const id = useId();
  return (
    <section
      id={anchor}
      aria-labelledby={id}
      className="grid max-w-[980px] grid-cols-[minmax(0,1fr)] gap-4 border-border border-t py-7 first:border-t-0 @min-[46rem]:grid-cols-[236px_minmax(0,1fr)] @min-[46rem]:gap-x-14 @min-[46rem]:py-8.5"
    >
      <header className="flex flex-col items-start gap-1.5">
        <h2
          ref={headingRef}
          tabIndex={headingRef ? -1 : undefined}
          id={id}
          className="break-words font-serif text-[21px] leading-7"
        >
          {title}
        </h2>
        {intro && <p className="text-ink-muted">{intro}</p>}
        {action}
      </header>
      <div className="flex min-w-0 flex-col gap-4">{children}</div>
    </section>
  );
}
