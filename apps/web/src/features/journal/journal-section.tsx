import { type ReactNode, useId } from "react";

export function JournalSection({
  title,
  action,
  children,
}: {
  title: string;
  action?: ReactNode;
  children: ReactNode;
}) {
  const id = useId();
  return (
    <section aria-labelledby={id} className="flex flex-col gap-3">
      <div className="flex min-h-9 flex-wrap items-center justify-between gap-3 touch:min-h-11">
        <h2 id={id} className="font-[560] font-serif text-xl leading-7">
          {title}
        </h2>
        {action}
      </div>
      {children}
    </section>
  );
}
