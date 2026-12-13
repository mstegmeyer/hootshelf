import { useEffect, useId, useState } from "react";
import { useTranslation } from "react-i18next";
import { cn } from "../../lib/cn";
import { fromParts, toParts } from "../../lib/duration";

type Parts = { hours: string; minutes: string; seconds: string };

const partsOf = (value: number | null): Parts => {
  if (value === null) return { hours: "", minutes: "", seconds: "" };
  const { hours, minutes, seconds } = toParts(value);
  return {
    hours: String(hours),
    minutes: String(minutes),
    seconds: String(seconds),
  };
};

/** Hours, minutes and optionally seconds, as one time in milliseconds. */
export function TimeField({
  label,
  hint,
  value,
  onChange,
  withSeconds = false,
  name,
  size,
}: {
  label: string;
  hint?: string;
  value: number | null;
  onChange: (ms: number | null) => void;
  withSeconds?: boolean;
  name?: string;
  size?: "large";
}) {
  const { t } = useTranslation("common");
  const hintId = useId();
  const [parts, setParts] = useState(() => partsOf(value));

  useEffect(() => {
    if (value !== fromParts(parts)) setParts(partsOf(value));
  }, [value, parts]);

  const change = (key: keyof Parts, text: string) => {
    const next = { ...parts, [key]: text };
    setParts(next);
    onChange(fromParts(next));
  };

  const units: { key: keyof Parts; name: string; unit: string }[] = [
    { key: "hours", name: t("time.hours"), unit: t("time.hoursUnit") },
    { key: "minutes", name: t("time.minutes"), unit: t("time.minutesUnit") },
    ...(withSeconds
      ? [
          {
            key: "seconds" as const,
            name: t("time.seconds"),
            unit: t("time.secondsUnit"),
          },
        ]
      : []),
  ];

  return (
    <fieldset
      aria-describedby={hint ? hintId : undefined}
      className="flex min-w-0 flex-col gap-1.5"
    >
      <legend className="mb-1.5 font-semibold text-[13px] leading-[18px]">
        {label}
      </legend>
      <div className="flex items-baseline gap-3">
        {units.map(({ key, name: unitName, unit }) => (
          <label key={key} className="flex items-baseline gap-1.5">
            <input
              type="number"
              inputMode="numeric"
              min={0}
              aria-label={unitName}
              value={parts[key]}
              onChange={(event) => change(key, event.target.value)}
              className={cn(
                "rounded-lg border border-control bg-surface text-ink tabular-nums",
                size === "large"
                  ? "h-16 w-[96px] rounded-xl px-3.5 font-semibold font-serif text-4xl"
                  : "h-10 w-16 px-3 text-sm",
              )}
            />
            <span
              aria-hidden="true"
              className={cn(
                "text-ink-muted",
                size === "large" ? "text-lg leading-6" : "text-sm",
              )}
            >
              {unit}
            </span>
          </label>
        ))}
      </div>
      {hint && (
        <p id={hintId} className="text-[13px] text-ink-muted leading-[18px]">
          {hint}
        </p>
      )}
      {name && (
        <input type="hidden" name={name} value={value === null ? "" : value} />
      )}
    </fieldset>
  );
}
