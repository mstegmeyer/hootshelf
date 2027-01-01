import { cn } from "../../lib/cn";
import { coverColor } from "../books/book-cover";

/** The first letter of a name, in a colour that stays the person's own. */
export function Avatar({
  id,
  name,
  className,
}: {
  id: string;
  name: string;
  className?: string;
}) {
  return (
    <span
      aria-hidden
      className={cn(
        "flex size-[46px] shrink-0 items-center justify-center rounded-full font-semibold text-lg text-white",
        className,
      )}
      style={{ background: coverColor(id) }}
    >
      {name.charAt(0).toUpperCase()}
    </span>
  );
}
