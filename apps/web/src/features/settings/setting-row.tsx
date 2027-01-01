import { type ReactNode, useId } from "react";
import { FormError } from "../../components/ui/field";

/** How wide a field or a select in a row is: all of it where the row is narrow. */
export const rowFieldClass = "w-full @min-[30rem]:w-[250px]";

/** One setting in a section: its name and a word about it, and the control beside them. */
export function SettingRow({
  anchor,
  title,
  hint,
  error,
  children,
}: {
  /** The row's `id`, for links to it. */
  anchor?: string;
  title: string;
  hint?: ReactNode;
  /** Why it was not saved. */
  error?: ReactNode;
  /** Gets the ids of the name and of the hint, to be labelled by. */
  children: (ids: { title: string; hint: string | undefined }) => ReactNode;
}) {
  const id = useId();
  const hintId = hint ? `${id}-hint` : undefined;
  return (
    <div
      id={anchor}
      className="-mx-3 rounded-xl px-3 py-[15px] outline-none first:pt-0 last:pb-0"
    >
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2.5">
        <div className="min-w-0 grow basis-[200px]">
          <p id={id} className="font-[620] text-base">
            {title}
          </p>
          {hint && (
            <p id={hintId} className="mt-0.5 text-ink-muted">
              {hint}
            </p>
          )}
        </div>
        {children({ title: id, hint: hintId })}
      </div>
      <FormError>{error}</FormError>
    </div>
  );
}
