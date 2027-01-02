import { type ComponentProps, useId } from "react";
import { cn } from "../../lib/cn";
import { fieldClass, labelClass } from "./field";

export function TextareaField({
  label,
  className,
  ...props
}: ComponentProps<"textarea"> & { label: string }) {
  const id = useId();
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className={labelClass}>
        {label}
      </label>
      <textarea
        id={id}
        className={cn(fieldClass, "min-h-24 px-3.5 py-3", className)}
        {...props}
      />
    </div>
  );
}
