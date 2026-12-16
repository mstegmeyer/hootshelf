import { ArrowUpRight, Check, MapPin } from "lucide-react";

const icons = { lent: ArrowUpRight, location: MapPin, finished: Check };

/**
 * A short status behind its pictogram. With a `label`, the sentence the
 * pictogram stands for, the line is named with it for screen readers and in a
 * tooltip.
 */
export function StatusLine({
  icon,
  label,
  className,
  children,
}: {
  icon: keyof typeof icons;
  label?: string;
  className?: string;
  children: React.ReactNode;
}) {
  const Icon = icons[icon];
  const line = (
    <>
      <Icon
        aria-hidden
        size={12}
        strokeWidth={2.5}
        className="mr-1 inline align-[-1px]"
      />
      {children}
    </>
  );
  if (!label) return <span className={className}>{line}</span>;
  return (
    <span role="img" aria-label={label} title={label} className={className}>
      {line}
    </span>
  );
}
