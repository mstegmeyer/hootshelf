import {
  type FilePatterns,
  layoutOfPatterns,
  patternKinds,
  patternLayouts,
  usesSeries,
} from "@hootshelf/core";
import { useId, useState } from "react";
import { useTranslation } from "react-i18next";
import { cn } from "../../lib/cn";
import { PatternField } from "./pattern-field";
import { examplePath } from "./preview-tree";
import { whitePlague } from "./samples";

function Choice({
  name,
  label,
  text,
  second,
  checked,
  saving,
  onChoose,
}: {
  /** The radio group's. */
  name: string;
  label: string;
  text: string;
  second?: string;
  checked: boolean;
  saving: boolean;
  onChoose: () => void;
}) {
  const id = useId();
  return (
    <label
      className={cn(
        "flex cursor-pointer items-start gap-3 border-border border-t px-3.5 py-3 first-of-type:border-t-0 has-disabled:cursor-default has-aria-disabled:cursor-default",
        checked && "bg-accent-tint-light",
      )}
    >
      <input
        type="radio"
        name={name}
        checked={checked}
        aria-disabled={saving}
        onChange={() => {
          if (!saving) onChoose();
        }}
        aria-labelledby={`${id}-label`}
        aria-describedby={`${id}-text`}
        className="mt-px size-[18px] shrink-0 accent-accent"
      />
      <span className="flex min-w-0 flex-col gap-0.5">
        <span id={`${id}-label`} className="font-semibold text-sm">
          {label}
        </span>
        <span
          id={`${id}-text`}
          className="flex flex-col gap-0.5 text-[13px] text-ink-muted leading-[18px] wrap-anywhere"
        >
          <span>{text}</span>
          {second && <span>{second}</span>}
        </span>
      </span>
    </label>
  );
}

/**
 * The ready layouts, and "Own patterns" with a field for each kind of book.
 * While they are `saving` they take no input, but keep the focus.
 */
export function LayoutList({
  value,
  onChange,
  readOnly,
  saving,
}: {
  value: FilePatterns;
  onChange: (value: FilePatterns) => void;
  readOnly: boolean;
  saving: boolean;
}) {
  const { t } = useTranslation("file-patterns");
  const name = useId();
  // Kept apart from the patterns: typing those of a layout must not fold the
  // fields away.
  const [own, setOwn] = useState(() => layoutOfPatterns(value) === null);
  const chosen = own ? null : layoutOfPatterns(value);
  return (
    <div className="rounded-xl border border-border">
      <fieldset
        disabled={readOnly}
        className={cn(
          "overflow-hidden rounded-t-[11px]",
          chosen !== null && "rounded-b-[11px]",
        )}
      >
        <legend className="sr-only">{t("layouts.label")}</legend>
        {patternLayouts.map(({ id, patterns }) => (
          <Choice
            key={id}
            name={name}
            label={t(`layouts.${id}`)}
            text={examplePath("ebook", patterns.ebook)}
            second={
              usesSeries(patterns.ebook)
                ? t("withoutSeries", {
                    path: examplePath("ebook", patterns.ebook, whitePlague),
                  })
                : undefined
            }
            checked={chosen === id}
            saving={saving}
            onChoose={() => {
              setOwn(false);
              onChange(patterns);
            }}
          />
        ))}
        <Choice
          name={name}
          label={t("layouts.own")}
          text={t("ownHint")}
          checked={chosen === null}
          saving={saving}
          onChoose={() => setOwn(true)}
        />
      </fieldset>
      {chosen === null && (
        <div className="flex flex-col gap-5 border-border border-t px-3.5 pt-4 pb-4.5">
          {patternKinds.map((kind) => (
            <PatternField
              key={kind}
              kind={kind}
              value={value[kind]}
              readOnly={readOnly}
              saving={saving}
              onChange={(pattern) => onChange({ ...value, [kind]: pattern })}
            />
          ))}
        </div>
      )}
    </div>
  );
}
