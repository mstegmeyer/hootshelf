import { Pencil } from "lucide-react";
import type { ComponentProps } from "react";
import { PlainButton } from "../../components/ui/button";

/** The pencil that opens a dialog for what stands next to it. */
export function EditButton({
  label,
  ...props
}: Omit<ComponentProps<typeof PlainButton>, "children"> & { label: string }) {
  return (
    <PlainButton
      aria-label={label}
      className="-mr-2 flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-lg text-accent hover:bg-raised hover:text-accent-hover md:size-9"
      {...props}
    >
      <Pencil aria-hidden size={18} />
    </PlainButton>
  );
}
