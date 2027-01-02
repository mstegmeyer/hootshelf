import { fold } from "@hootshelf/core";
import { Plus, X } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Field, fieldClass } from "../../components/ui/field";
import { PickList } from "../../components/ui/pick-list";
import { cn } from "../../lib/cn";
import { type SeriesChoice, useSeries } from "./queries";

/** A series found by a lookup that the library does not have yet. */
export type SeriesSuggestion = { name: string; position: number | null };

/**
 * Combobox for picking an existing series or creating a new one, paired with
 * a decimal "Number" input (e.g. 1.5).
 */
export function SeriesField({
  value,
  position,
  suggestion,
  onChange,
  onPositionChange,
}: {
  value: SeriesChoice | null;
  position: number | null;
  /** Offered under the field until a series is typed or chosen. */
  suggestion?: SeriesSuggestion;
  onChange: (value: SeriesChoice | null) => void;
  onPositionChange: (position: number | null) => void;
}) {
  const { t } = useTranslation("series");
  const allSeries = useSeries();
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
  const [activeIndex, setActiveIndex] = useState(-1);
  const emitted = useRef<SeriesChoice | null>(null);

  // Sync displayed name when series list loads or initial choice changes. A
  // choice this field emitted itself is skipped: its text is what was typed.
  useEffect(() => {
    if (value && value !== emitted.current && "id" in value) {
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
  const listVisible = open && (matches.length > 0 || canCreate);
  const optionCount = matches.length + (canCreate ? 1 : 0);
  const optionId = (index: number) => `${listboxId}-${index}`;

  useEffect(() => {
    if (activeIndex >= 0) {
      document
        .getElementById(`${listboxId}-${activeIndex}`)
        ?.scrollIntoView({ block: "nearest" });
    }
  }, [activeIndex, listboxId]);

  const emit = (next: SeriesChoice | null) => {
    emitted.current = next;
    onChange(next);
  };

  const choose = (next: SeriesChoice | null, label: string) => {
    setText(label);
    emit(next);
    if (!next) onPositionChange(null);
    setOpen(false);
    setActiveIndex(-1);
  };

  const chooseActive = () => {
    const item = matches[activeIndex];
    if (item) choose({ id: item.id }, item.name);
    else choose({ name: trimmed }, trimmed);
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
            aria-expanded={listVisible}
            aria-controls={listboxId}
            aria-activedescendant={
              listVisible && activeIndex >= 0
                ? optionId(activeIndex)
                : undefined
            }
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
              setActiveIndex(-1);
              const nextTrimmed = nextText.trim();
              if (!nextTrimmed) {
                emit(null);
                onPositionChange(null);
              } else {
                const match = allSeries.find(
                  (s) => fold(s.name) === fold(nextTrimmed),
                );
                emit(match ? { id: match.id } : { name: nextTrimmed });
              }
            }}
            onKeyDown={(event) => {
              if (event.key === "ArrowDown" || event.key === "ArrowUp") {
                event.preventDefault();
                if (!listVisible) {
                  setOpen(true);
                  return;
                }
                const from =
                  activeIndex < 0 && event.key === "ArrowUp" ? 0 : activeIndex;
                const step = event.key === "ArrowDown" ? 1 : -1;
                setActiveIndex((optionCount + from + step) % optionCount);
              } else if (
                event.key === "Enter" &&
                listVisible &&
                activeIndex >= 0
              ) {
                event.preventDefault();
                chooseActive();
              } else if (event.key === "Escape" && listVisible) {
                event.stopPropagation();
                setOpen(false);
                setActiveIndex(-1);
              }
            }}
            className={cn(
              fieldClass,
              "h-[46px] min-h-fit w-full min-w-0 pr-8 pl-3.5",
            )}
          />
          {text && (
            <button
              type="button"
              aria-label={t("clear")}
              onClick={() => choose(null, "")}
              className="absolute right-1.5 flex size-7 cursor-pointer items-center justify-center rounded-md text-ink-muted hover:bg-raised hover:text-ink"
            >
              <X aria-hidden size={14} />
            </button>
          )}
        </div>
        {listVisible && (
          <div
            id={listboxId}
            role="listbox"
            className="absolute top-full right-0 left-0 z-30 mt-1 max-h-52 overflow-y-auto rounded-lg border border-border bg-surface p-1 shadow-lg"
          >
            {matches.map((item, index) => {
              const selected =
                value !== null && "id" in value && value.id === item.id;
              return (
                <button
                  key={item.id}
                  id={optionId(index)}
                  type="button"
                  role="option"
                  aria-selected={index === activeIndex}
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => choose({ id: item.id }, item.name)}
                  className={cn(
                    "flex w-full cursor-pointer items-center justify-between rounded-md px-2.5 py-2 text-left text-sm hover:bg-raised",
                    index === activeIndex && "bg-raised",
                    selected && "font-semibold text-accent",
                  )}
                >
                  <span className="truncate">{item.name}</span>
                </button>
              );
            })}
            {canCreate && (
              <button
                id={optionId(matches.length)}
                type="button"
                role="option"
                aria-selected={activeIndex === matches.length}
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => choose({ name: trimmed }, trimmed)}
                className={cn(
                  "flex w-full cursor-pointer items-center gap-1.5 rounded-md px-2.5 py-2 text-left font-medium text-accent text-sm hover:bg-raised",
                  activeIndex === matches.length && "bg-raised",
                )}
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
      {suggestion && value === null && !text && (
        <p className="col-span-2 -mt-1 text-ink-muted text-sm">
          {t("suggested")}{" "}
          <button
            type="button"
            onClick={() => {
              choose({ name: suggestion.name }, suggestion.name);
              onPositionChange(suggestion.position);
            }}
            className="cursor-pointer font-semibold text-accent hover:text-accent-hover"
          >
            {suggestion.name}
          </button>
        </p>
      )}
    </div>
  );
}

/** The series of the library to pick one by its name, or to start a new one. */
export function SeriesList({
  value,
  onChoose,
}: {
  /** The name of the book's series, empty for none. */
  value: string;
  onChoose: (name: string) => void;
}) {
  const { t } = useTranslation("series");
  const allSeries = useSeries();
  const [search, setSearch] = useState("");
  const typed = search.trim();
  const query = fold(typed);
  const matches = allSeries.filter((s) => fold(s.name).includes(query));
  const isNew = typed !== "" && !allSeries.some((s) => fold(s.name) === query);

  return (
    <PickList
      label={t("series")}
      search={{
        label: t("series"),
        value: search,
        onChange: setSearch,
        placeholder: t("placeholder"),
        maxLength: 200,
      }}
      groups={[
        {
          items: matches.map((s) => ({
            key: s.id,
            label: s.name,
            selected: s.name === value,
            choose: () => onChoose(s.name),
          })),
        },
        {
          items: [
            ...(isNew
              ? [
                  {
                    key: "new",
                    label: t("create", { name: typed }),
                    accent: true,
                    choose: () => onChoose(typed),
                  },
                ]
              : []),
            ...(value && !typed
              ? [{ key: "none", label: t("clear"), choose: () => onChoose("") }]
              : []),
          ],
        },
      ]}
      empty={typed && matches.length === 0 ? t("noneFound") : undefined}
    />
  );
}
