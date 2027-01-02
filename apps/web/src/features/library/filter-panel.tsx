import { findOptions, searchFrom } from "@hootshelf/core";
import { Link } from "@tanstack/react-router";
import { ChevronDown, ListFilter, X } from "lucide-react";
import { type RefObject, useId, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button, ringDelay } from "../../components/ui/button";
import { Kept, useKept } from "../../components/ui/kept";
import { PickList } from "../../components/ui/pick-list";
import { PickerPopup } from "../../components/ui/picker";
import { Pill } from "../../components/ui/pill";
import { Ring } from "../../components/ui/ring";
import { cn } from "../../lib/cn";
import { useFormat } from "../../lib/format";
import { useKeyboardRoom } from "../../lib/keyboard";
import { useDesktop } from "../../lib/use-desktop";
import { PlaceList } from "../locations/place-list";
import { type Filter, type Option, useFilters } from "./library-filters";
import {
  filterCount,
  type LibraryFilters,
  type LibrarySearch,
  noFilters,
} from "./search";

type Changed = (changes: Partial<LibrarySearch>) => void;

/**
 * "Filter" with the number of filters set, and the panel that it opens beside
 * the books, on phones a sheet. Every choice there works at once.
 */
export function FilterPanel({
  filters,
  offered,
  open,
  onOpenChange,
  onChange,
  button,
}: {
  filters: LibraryFilters;
  /** What the filters offer when the panel opens. */
  offered: Filter[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onChange: Changed;
  button: RefObject<HTMLButtonElement | null>;
}) {
  const { t } = useTranslation("library");
  const format = useFormat();
  const setId = useId();
  const count = filterCount(filters);
  const kept = useRef(new Map<string, unknown>());
  return (
    <>
      <PickerPopup
        title={t("chips.filter")}
        open={open}
        onOpenChange={(next) => {
          if (next) kept.current.clear();
          onOpenChange(next);
        }}
        sheetClassName="scroll-pb-28 max-md:bottom-(--keyboard,0px) max-md:max-h-[calc(var(--above-keyboard,100dvh)-max(48px,env(safe-area-inset-top)+16px))] max-md:pb-0"
        popoverClassName="max-h-(--radix-popover-content-available-height) w-[380px] scroll-pb-28 gap-5 overflow-y-auto rounded-panel px-5 pt-5 pb-0"
        trigger={
          <Button
            ref={button}
            variant="secondary"
            aria-describedby={count > 0 ? setId : undefined}
            className="px-3.5"
          >
            <ListFilter aria-hidden size={17} />
            {t("chips.filter")}
            {count > 0 && (
              <span
                aria-hidden
                className="-mr-1 min-w-5 rounded-full bg-accent px-1.5 text-center text-on-accent text-xs tabular-nums leading-5 forced-colors:border"
              >
                {format.number(count)}
              </span>
            )}
          </Button>
        }
      >
        <Kept value={kept.current}>
          <Choices
            filters={filters}
            offered={offered}
            onChange={onChange}
            onClose={() => onOpenChange(false)}
          />
        </Kept>
      </PickerPopup>
      <span id={setId} hidden>
        {t("chips.filtersSet", { count })}
      </span>
    </>
  );
}

function Choices({
  filters,
  offered,
  onChange,
  onClose,
}: {
  filters: LibraryFilters;
  offered: Filter[];
  onChange: Changed;
  onClose: () => void;
}) {
  const { t } = useTranslation(["library", "common"]);
  const [atFirst] = useKept("offered", offered);
  const { all, fitting, isStale } = useFilters(filters, atFirst);
  useKeyboardRoom();
  /** A number is only said of the filters it was counted for. */
  const [counted, setCounted] = useState(isStale ? undefined : fitting);
  if (!isStale && counted !== fitting) setCounted(fitting);
  const showBooks =
    counted === undefined
      ? t("sheet.done")
      : counted === 0
        ? t("chips.noneFit")
        : t("chips.show", { count: counted });

  return (
    <>
      {/* The sheet has a head of its own. */}
      {useDesktop() && (
        <div className="flex items-center justify-between gap-4">
          <h2 className="font-[560] font-serif text-[1.4375rem] leading-[1.2]">
            {t("chips.filter")}
          </h2>
          <button
            type="button"
            aria-label={t("common:form.close")}
            onClick={onClose}
            className="-my-1 -mr-2 flex size-[42px] shrink-0 cursor-pointer items-center justify-center rounded-full text-ink hover:bg-raised"
          >
            <X aria-hidden size={20} />
          </button>
        </div>
      )}
      <div>
        {all
          .filter((filter) => filter.visible)
          .map((filter) => {
            const choose = (value: string | undefined) =>
              onChange(filter.write(value));
            const Choice =
              filter.key === "location"
                ? Places
                : filter.key === "reading" || filter.key === "format"
                  ? Chips
                  : Unfolding;
            return (
              <Choice key={filter.key} filter={filter} onChoose={choose} />
            );
          })}
      </div>
      <div className="-mx-5 sticky bottom-0 z-10 mt-auto flex gap-2.5 bg-linear-to-t from-75% from-surface to-transparent px-5 pt-5 pb-[max(20px,env(safe-area-inset-bottom))]">
        <Button
          variant="secondary"
          className="min-h-12"
          blocked={filterCount(filters) === 0}
          onClick={() => onChange(noFilters)}
        >
          {t("chips.clear")}
        </Button>
        <Button
          onClick={onClose}
          aria-busy={isStale || undefined}
          className="min-h-12 min-w-0 flex-1"
        >
          {isStale && (
            <span className="animate-ring-in" style={ringDelay}>
              <Ring phase="working" />
            </span>
          )}
          {showBooks}
        </Button>
        <p aria-live="polite" className="sr-only">
          {isStale ? "" : showBooks}
        </p>
      </div>
    </>
  );
}

type ChoiceProps = {
  filter: Filter;
  onChoose: (value: string | undefined) => void;
};

const headingClass = "mb-2 font-semibold text-sm";

function Chips({ filter, onChoose }: ChoiceProps) {
  const format = useFormat();
  const id = useId();
  return (
    <fieldset aria-labelledby={id} className="mb-5 min-w-0">
      <h3 id={id} className={headingClass}>
        {filter.label}
      </h3>
      <div className="flex flex-wrap gap-2">
        {filter.options.map(({ value, label, count, icon }) => {
          const isChosen = value === filter.value;
          return (
            <Pill
              key={value}
              pressed={isChosen}
              aria-labelledby={`${id}-${value}`}
              aria-describedby={`${id}-${value}-count`}
              onClick={() => onChoose(isChosen ? undefined : value)}
              className={cn(!isChosen && count === 0 && "text-ink-muted")}
            >
              {icon}
              <span id={`${id}-${value}`}>{label}</span>
              <span
                id={`${id}-${value}-count`}
                className={cn(
                  "text-xs tabular-nums",
                  !isChosen && "text-ink-muted",
                )}
              >
                {format.number(count)}
              </span>
            </Pill>
          );
        })}
      </div>
    </fieldset>
  );
}

function Places({ filter, onChoose }: ChoiceProps) {
  const format = useFormat();
  const counts = new Map(
    filter.options.map((o) => [o.value, format.number(o.count)]),
  );
  const notPlaced = filter.options.find((o) => o.value === "none");
  return (
    <section className="mb-5">
      <h3 className={headingClass}>{filter.label}</h3>
      <div className="-mx-2.5 flex flex-col gap-2">
        <PlaceList
          inline
          label={filter.label}
          places={filter.places ?? []}
          chosen={filter.value ?? ""}
          none={{
            label: filter.anyLabel,
            count: format.number(filter.anyCount),
          }}
          last={
            notPlaced && {
              id: notPlaced.value,
              label: notPlaced.label,
              count: counts.get(notPlaced.value),
            }
          }
          countOf={(id) => counts.get(id)}
          searchable={filter.options.length >= searchFrom}
          onChoose={(id) => onChoose(id || undefined)}
        />
      </div>
    </section>
  );
}

/** A filter with many values: its list opens under it. */
function Unfolding({ filter, onChoose }: ChoiceProps) {
  const [open, setOpen] = useKept(`${filter.key}.open`, false);
  const id = useId();
  return (
    <section className="border-border border-t">
      <h3>
        <button
          type="button"
          aria-expanded={open}
          aria-controls={open ? id : undefined}
          onClick={() => setOpen(!open)}
          className="flex min-h-12 w-full cursor-pointer items-center justify-between gap-4 text-left"
        >
          <span className="font-semibold text-sm">{filter.label}</span>
          <span className="flex min-w-0 items-center gap-1.5 text-ink-muted text-sm">
            <span className="truncate">{filter.chosen ?? filter.anyLabel}</span>
            <ChevronDown
              aria-hidden
              size={16}
              className={cn("shrink-0", open && "rotate-180")}
            />
          </span>
        </button>
      </h3>
      {open && (
        <div id={id} className="-mx-2.5 flex flex-col gap-2 pb-3">
          <Values filter={filter} onChoose={onChoose} />
        </div>
      )}
    </section>
  );
}

function Values({ filter, onChoose }: ChoiceProps) {
  const { t } = useTranslation(["library", "genres", "series"]);
  const format = useFormat();
  const [search, setSearch] = useKept(`${filter.key}.search`, "");
  const texts =
    filter.key === "genre"
      ? { find: t("genres:find"), none: t("genres:noneFound") }
      : filter.key === "narrator"
        ? { find: t("sheet.findNarrator"), none: t("narrator.noneFound") }
        : { find: t("sheet.findSeries"), none: t("series:noneFound") };
  const searching = search.trim() !== "";
  const found = findOptions(filter.options, search);
  const any = { value: "", label: filter.anyLabel, count: filter.anyCount };
  const item = ({ value, label, count }: Option) => ({
    key: value,
    label,
    count: format.number(count),
    selected: value === (filter.value ?? ""),
    choose: () => onChoose(value || undefined),
  });
  return (
    <>
      <PickList
        inline
        label={filter.label}
        search={
          filter.options.length >= searchFrom
            ? { label: texts.find, value: search, onChange: setSearch }
            : undefined
        }
        groups={[{ items: (searching ? found : [any, ...found]).map(item) }]}
        empty={searching && found.length === 0 ? texts.none : undefined}
      />
      {filter.key === "genre" && (
        <Link
          to="/settings/genres"
          className="flex min-h-10 items-center self-start rounded-control px-2.5 font-medium text-sm no-underline touch:min-h-11"
        >
          {t("genres:edit")}
        </Link>
      )}
    </>
  );
}
