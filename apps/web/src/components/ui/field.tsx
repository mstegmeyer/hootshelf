import { type ComponentProps, type ReactNode, useId } from "react";
import { cn } from "../../lib/cn";

export const labelClass = "font-semibold text-sm leading-tight";

/** What every field shares; its height is up to the field. */
export const fieldClass =
  "rounded-[13px] border border-control bg-surface text-[0.9375rem] text-ink focus-visible:-outline-offset-1 disabled:border-border disabled:bg-raised disabled:text-ink-muted";

type FieldProps = ComponentProps<"input"> & {
  label: string;
  hint?: string;
  /** Why what stands in it will not do. */
  error?: string;
};

export function Field({ label, hint, error, className, ...props }: FieldProps) {
  const id = useId();
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <label htmlFor={id} className={labelClass}>
        {label}
      </label>
      <input
        id={id}
        aria-describedby={
          [error && `${id}-error`, hint && `${id}-hint`]
            .filter(Boolean)
            .join(" ") || undefined
        }
        aria-invalid={error ? true : undefined}
        className={cn(fieldClass, "h-[46px] min-h-fit px-3.5", className)}
        {...props}
      />
      {error && (
        <p id={`${id}-error`} className="text-danger text-sm">
          {error}
        </p>
      )}
      {hint && (
        <p
          id={`${id}-hint`}
          className="text-[13px] text-ink-muted leading-[18px]"
        >
          {hint}
        </p>
      )}
    </div>
  );
}

export function FormError({ children }: { children?: ReactNode }) {
  if (!children) return null;
  return (
    <p role="alert" className="text-danger text-sm">
      {children}
    </p>
  );
}
