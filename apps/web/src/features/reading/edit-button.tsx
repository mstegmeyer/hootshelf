import { Pencil } from "lucide-react";
import type { ComponentProps } from "react";

/** The pencil that opens a dialog for what stands next to it. */
export function EditButton({
  label,
  ...props
}: Omit<ComponentProps<"button">, "children"> & { label: string }) {
  return (
    <button
      type="button"
      aria-label={label}
      className="-mr-2 flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-lg text-accent hover:bg-sidebar hover:text-accent-hover md:size-9"
      {...props}
    >
      <Pencil aria-hidden size={18} />
    </button>
  );
}
