import { fold } from "@hootshelf/core";
import { useQuery } from "@tanstack/react-query";
import { Plus, X } from "lucide-react";
import { useEffect, useId, useState } from "react";
import { useTranslation } from "react-i18next";
import { Field } from "../../components/ui/field";
import { cn } from "../../lib/cn";
import { type SeriesChoice, seriesQuery } from "./queries";

/**
 * Combobox for picking an existing series or creating a new one, paired with
 * a decimal "Number" input (e.g. 1.5).
 */
export function SeriesField({
  value,
  position,
  onChange,
  onPositionChange,
}: {
  value: SeriesChoice | null;
  position: number | null;
  onChange: (value: SeriesChoice | null) => void;
  onPositionChange: (position: number | null) => void;
}) {
  const { t } = useTranslation("series");
  const { data: allSeries = [] } = useQuery(seriesQuery);
  const inputId = useId();
  const listboxId = useId();

  const selectedName =
    value === null
      ? ""
      : "id" in value
        ? (allSeries.find((s) => s.id === value.id)?.name ?? "")
        : value.name;

  const [text, setText] = useState(selectedName);
  const [open, setOpen] = useState(false);

  // Sync displayed name when series list loads or initial choice changes.
  useEffect(() => {
    if (value && "id" in value) {
      const found = allSeries.find((s) => s.id === value.id);
      if (found) setText(found.name);
    }
  }, [allSeries, value]);

  const trimmed = text.trim();
  const foldedQuery = fold(trimmed);
  const matches = foldedQuery
    ? allSeries.filter((s) => fold(s.name).includes(foldedQuery))
    : allSeries;
  const exactMatch = foldedQuery
    ? allSeries.find((s) => fold(s.name) === foldedQuery)
    : undefined;
  const canCreate = Boolean(trimmed) && !exactMatch;

  const choose = (next: SeriesChoice | null, label: string) => {
    setText(label);
    onChange(next);
    if (!next) onPositionChange(null);
    setOpen(false);
  };

  return (
    <div className="grid grid-cols-[minmax(0,1fr)_120px] gap-3">
      <div className="relative flex flex-col gap-1.5">
        <label
          htmlFor={inputId}
          className="font-semibold text-[13px] leading-[18px]"
        >
          {t("series")}
        </label>
        <div className="relative flex items-center">
          <input
            id={inputId}
            role="combobox"
            aria-expanded={open && (matches.length > 0 || canCreate)}
            aria-controls={listboxId}
            aria-autocomplete="list"
            autoComplete="off"
            placeholder={t("placeholder")}
            value={text}
            maxLength={200}
            onFocus={() => setOpen(true)}
            onBlur={() => setOpen(false)}
            onChange={(event) => {
              const nextText = event.target.value;
              setText(nextText);
              setOpen(true);
              const nextTrimmed = nextText.trim();
              if (!nextTrimmed) {
                onChange(null);
                onPositionChange(null);
              } else {
                const match = allSeries.find(
                  (s) => fold(s.name) === fold(nextTrimmed),
                );
                onChange(match ? { id: match.id } : { name: nextTrimmed });
              }
            }}
            onKeyDown={(event) => {
              if (event.key === "Escape") {
                setOpen(false);
              }
            }}
            className="h-10 w-full min-w-0 rounded-lg border border-control bg-surface pr-8 pl-3 text-ink text-sm placeholder:text-ink-muted"
          />
          {text && (
            <button
              type="button"
              aria-label={t("clear")}
              onClick={() => choose(null, "")}
              className="absolute right-1.5 flex size-7 cursor-pointer items-center justify-center rounded-md text-ink-muted hover:bg-ground hover:text-ink"
            >
              <X aria-hidden size={14} />
            </button>
          )}
        </div>
        {open && (matches.length > 0 || canCreate) && (
          <div
            id={listboxId}
            role="listbox"
            className="absolute top-full right-0 left-0 z-30 mt-1 max-h-52 overflow-y-auto rounded-lg border border-border bg-surface p-1 shadow-lg"
          >
            {matches.map((item) => {
              const selected =
                value !== null && "id" in value && value.id === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  role="option"
                  aria-selected={selected}
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => choose({ id: item.id }, item.name)}
                  className={cn(
                    "flex w-full cursor-pointer items-center justify-between rounded-md px-2.5 py-2 text-left text-sm hover:bg-ground",
                    selected && "font-semibold text-accent",
                  )}
                >
                  <span className="truncate">{item.name}</span>
                </button>
              );
            })}
            {canCreate && (
              <button
                type="button"
                role="option"
                aria-selected={false}
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => choose({ name: trimmed }, trimmed)}
                className="flex w-full cursor-pointer items-center gap-1.5 rounded-md px-2.5 py-2 text-left font-medium text-accent text-sm hover:bg-ground"
              >
                <Plus aria-hidden size={14} />
                <span className="truncate">
                  {t("create", { name: trimmed })}
                </span>
              </button>
            )}
          </div>
        )}
      </div>

      <Field
        label={t("number")}
        name="seriesPosition"
        type="number"
        inputMode="decimal"
        step="any"
        min={0}
        max={10000}
        disabled={value === null}
        value={position ?? ""}
        onChange={(event) => {
          const raw = event.target.value;
          if (raw === "") {
            onPositionChange(null);
          } else {
            const parsed = Number(raw);
            if (Number.isFinite(parsed) && parsed >= 0) {
              onPositionChange(parsed);
            }
          }
        }}
        className="w-full min-w-0 tabular-nums"
      />
    </div>
  );
}
