import { Star } from "lucide-react";
import { useId } from "react";
import { useTranslation } from "react-i18next";
import { cn } from "../../lib/cn";

const starCounts = [1, 2, 3, 4, 5];

/** A rating shown as five stars, read aloud as "4 of 5 stars". */
export function Stars({
  rating,
  size = 16,
}: {
  rating: number;
  size?: number;
}) {
  const { t } = useTranslation("reading");
  return (
    <span
      role="img"
      aria-label={t("review.stars", { rating })}
      className="inline-flex shrink-0 gap-0.5"
    >
      {starCounts.map((n) => (
        <Star
          key={n}
          aria-hidden
          size={size}
          strokeWidth={1.75}
          className={n <= rating ? "fill-accent text-accent" : "text-control"}
        />
      ))}
    </span>
  );
}

/**
 * Five stars as a radio group: the arrow keys move between them and pick one.
 * Pressing the chosen one again takes the rating back.
 */
export function StarPicker({
  value,
  onChange,
  big = false,
}: {
  value: number | null;
  onChange: (rating: number | null) => void;
  big?: boolean;
}) {
  const { t } = useTranslation("reading");
  const name = useId();
  return (
    <div
      role="radiogroup"
      aria-label={t("review.rating")}
      className="flex gap-0.5"
    >
      {starCounts.map((n) => (
        <label
          key={n}
          className={cn(
            "relative flex size-11 cursor-pointer items-center justify-center rounded-lg has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-accent",
            !big && "md:size-9",
          )}
        >
          <input
            type="radio"
            name={name}
            value={n}
            checked={value === n}
            aria-label={t("review.stars", { rating: n })}
            onChange={() => onChange(n)}
            onClick={() => {
              if (value === n) onChange(null);
            }}
            className="absolute inset-0 size-full cursor-[inherit] opacity-0"
          />
          <Star
            aria-hidden
            size={big ? 34 : 28}
            strokeWidth={1.75}
            className={cn(
              n <= (value ?? 0)
                ? big
                  ? "fill-amber text-amber"
                  : "fill-accent text-accent"
                : "text-control",
              big && n > (value ?? 0) && "text-white/60",
            )}
          />
        </label>
      ))}
    </div>
  );
}
