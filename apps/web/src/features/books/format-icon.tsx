import { Book, Headphones, Tablet } from "lucide-react";
import { cn } from "../../lib/cn";

const icons = { print: Book, ebook: Tablet, audiobook: Headphones };

/**
 * A book format's pictogram. With a `label` it stands for the words, so it
 * is named for screen readers and in a tooltip; without one the words are
 * beside it.
 */
export function FormatIcon({
  format,
  label,
  size = 16,
  strokeWidth = 2,
  className,
}: {
  format: keyof typeof icons;
  label?: string;
  size?: number;
  strokeWidth?: number;
  className?: string;
}) {
  const Icon = icons[format];
  const icon = (
    <Icon
      aria-hidden
      size={size}
      strokeWidth={strokeWidth}
      className={cn("shrink-0", className)}
    />
  );
  if (!label) return icon;
  return (
    <span role="img" aria-label={label} title={label} className="inline-flex">
      {icon}
    </span>
  );
}
