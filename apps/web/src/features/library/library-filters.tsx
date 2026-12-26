import {
  type Facet,
  findOptions,
  listedOptions,
  offersChoice,
  searchFrom,
} from "@hootshelf/core";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { ChevronDown, ChevronRight, SlidersHorizontal, X } from "lucide-react";
import { RadioGroup } from "radix-ui";
import { type ReactNode, useId, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "../../components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogTrigger,
} from "../../components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "../../components/ui/dropdown-menu";
import { PickList } from "../../components/ui/pick-list";
import { PickerPopup } from "../../components/ui/picker";
import { cn } from "../../lib/cn";
import { useFormat } from "../../lib/format";
import { FormatIcon } from "../books/format-icon";
import { useSortedGenres } from "../genres/queries";
import { PlaceList } from "../locations/place-list";
import { type LocationNode, locationsQuery } from "../locations/queries";
import { seriesQuery } from "../series/queries";
import { facetsQuery } from "./queries";
import {
  formats,
  type LibraryFilters,
  type LibrarySearch,
  type LibrarySort,
  readingFilters,
  sortParam,
  sorts,
} from "./search";

type FilterKey =
  "location" | "genre" | "reading" | "format" | "series" | "narrator";

type Option = {
  value: string;
  label: string;
  count: number;
  /** Stands before the words. */
  icon?: ReactNode;
};

type Filter = {
  key: FilterKey;
  label: string;
  anyLabel: string;
  anyCount: number;
  value: string | undefined;
  /** The chosen value's name. */
  chosen: string | undefined;
  options: Option[];
  /** The places among the options, for their tree. */
  places?: LocationNode[];
  visible: boolean;
  write: (value: string | undefined) => Partial<LibrarySearch>;
};

/**
 * The Library's filters with what each offers now: only values that have
 * books, with their counts, and only filters that would narrow the list.
 */
function useFilters(filters: LibraryFilters): Filter[] {
  const { t } = useTranslation(["library", "genres", "series"]);
  const { data: facets } = useQuery({
    ...facetsQuery(filters),
    placeholderData: keepPreviousData,
  });
  const { data: locations = [] } = useQuery(locationsQuery);
  const { data: allSeries = [] } = useQuery(seriesQuery);
  const genres = useSortedGenres();
  const { i18n } = useTranslation();

  const filter = <K extends FilterKey>(
    key: K,
    label: string,
    anyLabel: string,
    values: Omit<Option, "count">[],
    write: (value: string | undefined) => Partial<LibrarySearch>,
  ): Filter => {
    const facet: Facet | undefined = facets?.[key];
    const value = filters[key];
    return {
      key,
      label,
      anyLabel,
      anyCount: facet?.any ?? 0,
      value,
      chosen: values.find((option) => option.value === value)?.label,
      options: listedOptions(values, facet, value),
      visible: offersChoice(facet, value),
      write,
    };
  };

  const series = filter(
    "series",
    t("series:series"),
    t("series:any"),
    allSeries.map((s) => ({ value: s.id, label: s.name })),
    (value) => ({ series: value }),
  );
  // An empty series stays listed, marked, so that it can be reached to delete
  // it.
  const empty = allSeries
    .filter((s) => s.bookCount === 0)
    .map((s) => ({
      value: s.id,
      label: t("series:noBooks", { name: s.name }),
      count: 0,
    }));
  series.options = [
    ...series.options.filter((o) => !empty.some((e) => e.value === o.value)),
    ...empty,
  ];
  series.visible = series.value !== undefined || series.options.length > 0;

  const collator = new Intl.Collator(i18n.resolvedLanguage);
  // A narrator is only a name, so the counts are what lists them.
  const narrators = new Set(facets?.narrator.options.map((o) => o.value));
  if (filters.narrator) narrators.add(filters.narrator);
  const narrator = filter(
    "narrator",
    t("narrator.label"),
    t("narrator.any"),
    [...narrators]
      .sort(collator.compare)
      .map((name) => ({ value: name, label: name })),
    (value) => ({ narrator: value }),
  );
  narrator.visible =
    narrator.value !== undefined || narrator.options.length > 0;

  const location = filter(
    "location",
    t("location.label"),
    t("location.any"),
    [
      ...locations.map((node) => ({ value: node.id, label: node.name })),
      { value: "none", label: t("location.none") },
    ],
    (location) => ({ location }),
  );
  location.places = locations.filter((node) =>
    location.options.some((option) => option.value === node.id),
  );

  return [
    location,
    filter(
      "genre",
      t("genres:genre"),
      t("anyGenre"),
      [
        ...genres.map((genre) => ({ value: genre.id, label: genre.label })),
        { value: "none", label: t("genres:none") },
      ],
      (genre) => ({ genre }),
    ),
    filter(
      "reading",
      t("reading.label"),
      t("reading.any"),
      readingFilters.map((value) => ({ value, label: t(`reading.${value}`) })),
      (value) => ({ reading: readingFilters.find((v) => v === value) }),
    ),
    filter(
      "format",
      t("format.label"),
      t("format.any"),
      formats.map((value) => ({
        value,
        label: t(`format.${value}`),
        icon: <FormatIcon format={value} />,
      })),
      (value) => ({ format: formats.find((v) => v === value) }),
    ),
    series,
    narrator,
  ];
}

export function LibraryFilterBar({
  filters,
  onChange,
}: {
  filters: LibraryFilters;
  onChange: (changes: Partial<LibrarySearch>) => void;
}) {
  const all = useFilters(filters);
  const visible = all.filter((filter) => filter.visible);

  return (
    <>
      <div className="-mx-4 mb-4 flex gap-1.5 overflow-x-auto px-4 [scrollbar-width:none] empty:hidden md:hidden">
        {visible.map((filter) => {
          // Series and narrators have no chip of their own at phone width:
          // their lists are long.
          if (longList.includes(filter.key) && !filter.value) return null;
          return filter.value ? (
            <ClearChip
              key={filter.key}
              filter={filter}
              onClear={() => onChange(filter.write(undefined))}
            />
          ) : (
            <PickerChip
              key={filter.key}
              filter={filter}
              onChange={(value) => onChange(filter.write(value))}
            />
          );
        })}
      </div>
      <div className="mb-6 hidden flex-wrap items-center gap-2 md:flex">
        {visible.map((filter) => (
          <FilterMenu
            key={filter.key}
            filter={filter}
            onChange={(value) => onChange(filter.write(value))}
          />
        ))}
        <div className="ml-auto">
          <SortMenu
            value={filters.sort ?? (filters.series ? "series" : "added")}
            inSeries={Boolean(filters.series)}
            onChange={(sort) => onChange({ sort: sortParam(sort, filters) })}
          />
        </div>
      </div>
    </>
  );
}

const pillClass =
  "flex h-[34px] items-center gap-1.5 whitespace-nowrap rounded-full border px-3 font-medium text-sm md:text-[13px]";
const pillState = (active: boolean) =>
  active
    ? "border-ink bg-ink text-on-ink"
    : "border-control bg-surface text-ink hover:bg-ground";

const chipTarget = "flex h-11 shrink-0 cursor-pointer items-center";

/** A chosen filter at phone width: pressing it clears it. */
function ClearChip({
  filter,
  onClear,
}: {
  filter: Filter;
  onClear: () => void;
}) {
  const { t } = useTranslation("library");
  return (
    <button
      type="button"
      aria-label={t("clearFilter", {
        filter: filter.label,
        value: filter.chosen ?? "",
      })}
      onClick={onClear}
      className={chipTarget}
    >
      <span className={cn(pillClass, pillState(true))}>
        {filter.chosen ?? filter.label}
        <X aria-hidden size={14} />
      </span>
    </button>
  );
}

/** A filter not set, at phone width: its list opens in a sheet. */
function PickerChip({
  filter,
  onChange,
}: {
  filter: Filter;
  onChange: (value: string | undefined) => void;
}) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger className={chipTarget}>
        <span className={cn(pillClass, pillState(false))}>
          {filter.label}
          <ChevronDown aria-hidden size={14} />
        </span>
      </DialogTrigger>
      <DialogContent title={filter.label} layout="sheet">
        <FilterList
          filter={filter}
          onChange={(value) => {
            onChange(value);
            setOpen(false);
          }}
        />
      </DialogContent>
    </Dialog>
  );
}

const longList: FilterKey[] = ["series", "narrator"];

/** The filters whose list can be long, so it can be searched. */
const picked: FilterKey[] = ["location", "genre", ...longList];

function FilterMenu({
  filter,
  onChange,
}: {
  filter: Filter;
  onChange: (value: string | undefined) => void;
}) {
  const format = useFormat();
  const id = useId();
  const [open, setOpen] = useState(false);
  const trigger = cn(
    pillClass,
    pillState(filter.value !== undefined),
    "cursor-pointer pr-2.5",
  );
  const text = (
    <>
      {filter.chosen ? `${filter.label}: ${filter.chosen}` : filter.label}
      <ChevronDown aria-hidden size={14} />
    </>
  );
  if (picked.includes(filter.key)) {
    return (
      <PickerPopup
        title={filter.label}
        open={open}
        onOpenChange={setOpen}
        trigger={
          <button type="button" className={trigger}>
            {text}
          </button>
        }
      >
        <FilterList
          filter={filter}
          onChange={(value) => {
            onChange(value);
            setOpen(false);
          }}
        />
      </PickerPopup>
    );
  }
  const item = (
    value: string,
    label: string,
    count: number,
    icon?: ReactNode,
  ) => (
    <DropdownMenuRadioItem
      key={value}
      value={value}
      aria-labelledby={`${id}-${value}`}
      aria-describedby={`${id}-${value}-count`}
    >
      <span className="flex min-w-0 flex-1 items-center justify-between gap-6">
        <span className="flex items-center gap-2">
          {icon}
          <span id={`${id}-${value}`}>{label}</span>
        </span>
        <span id={`${id}-${value}-count`} className="text-ink-muted">
          {format.number(count)}
        </span>
      </span>
    </DropdownMenuRadioItem>
  );
  return (
    <DropdownMenu>
      <DropdownMenuTrigger className={trigger}>{text}</DropdownMenuTrigger>
      <DropdownMenuContent align="start">
        <DropdownMenuRadioGroup
          value={filter.value ?? ""}
          onValueChange={(next) => onChange(next || undefined)}
        >
          {item("", filter.anyLabel, filter.anyCount)}
          {filter.options.map((o) => item(o.value, o.label, o.count, o.icon))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** A filter's values as rows with their counts, for the sheets. */
function OptionList({
  label,
  value,
  anyLabel,
  anyCount,
  options,
  onChange,
}: {
  label: string;
  value: string | undefined;
  anyLabel: string;
  anyCount?: number;
  options: (Omit<Option, "count"> & { count?: number })[];
  onChange: (value: string | undefined) => void;
}) {
  const format = useFormat();
  const id = useId();
  return (
    <RadioGroup.Root
      aria-label={label}
      value={value ?? ""}
      // Arrow keys move through the rows, but only a press chooses.
      className="flex flex-col"
    >
      {[{ value: "", label: anyLabel, count: anyCount }, ...options].map(
        (option: Omit<Option, "count"> & { count?: number }) => (
          <RadioGroup.Item
            key={option.value}
            value={option.value}
            aria-labelledby={`${id}-${option.value}`}
            aria-describedby={`${id}-${option.value}-count`}
            onClick={() => onChange(option.value || undefined)}
            className={cn(
              "flex min-h-11 cursor-pointer items-center justify-between gap-4 border-border border-b text-left text-base last:border-b-0",
              option.value === (value ?? "") && "font-semibold text-accent",
            )}
          >
            <span className="flex items-center gap-2">
              {option.icon}
              <span id={`${id}-${option.value}`}>{option.label}</span>
            </span>
            {option.count !== undefined && (
              <span
                id={`${id}-${option.value}-count`}
                className="text-ink-muted"
              >
                {format.number(option.count)}
              </span>
            )}
          </RadioGroup.Item>
        ),
      )}
    </RadioGroup.Root>
  );
}

function SortMenu({
  value,
  inSeries,
  onChange,
}: {
  value: LibrarySort;
  inSeries: boolean;
  onChange: (value: LibrarySort) => void;
}) {
  const { t } = useTranslation("library");
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        aria-label={`${t("sort.label")}: ${t(`sort.${value}`)}`}
        className="flex h-[34px] cursor-pointer items-center gap-1 pr-1.5 pl-2.5 font-medium text-[13px]"
      >
        {t(`sort.${value}`)}
        <ChevronDown aria-hidden size={14} />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuRadioGroup
          value={value}
          onValueChange={(next) =>
            onChange(
              next === "series"
                ? "series"
                : (sorts.find((sort) => sort === next) ?? "added"),
            )
          }
        >
          {(inSeries ? (["series", ...sorts] as const) : sorts).map((sort) => (
            <DropdownMenuRadioItem key={sort} value={sort}>
              {t(`sort.${sort}`)}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/**
 * The phone's way to the sort and every filter: a row for each, which opens
 * its list in the same sheet.
 */
export function SortFilterSheet({
  filters,
  onChange,
}: {
  filters: LibraryFilters;
  onChange: (changes: Partial<LibrarySearch>) => void;
}) {
  const { t } = useTranslation("library");
  const all = useFilters(filters);
  const activeId = useId();
  const [open, setOpen] = useState(false);
  const [page, setPage] = useState<FilterKey | "sort">();
  const active = Boolean(filters.sort || all.some((filter) => filter.value));
  const sort: LibrarySort =
    filters.sort ?? (filters.series ? "series" : "added");

  const reset = () => {
    const changes: Partial<LibrarySearch> = { sort: undefined };
    for (const filter of all) Object.assign(changes, filter.write(undefined));
    onChange(changes);
  };
  const shown = all.find((filter) => filter.key === page);
  const title =
    shown?.label ??
    (page === "sort" ? t("sheet.sortBy") : undefined) ??
    t("sheet.title");

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        setPage(undefined);
      }}
    >
      <DialogTrigger
        aria-label={t("sheet.title")}
        aria-describedby={active ? activeId : undefined}
        className="relative flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-[10px] bg-segment text-ink md:hidden"
      >
        <SlidersHorizontal aria-hidden size={18} />
        {active && (
          <span
            aria-hidden
            className="absolute top-2 right-2 size-2.5 rounded-full border-2 border-segment bg-accent"
          />
        )}
      </DialogTrigger>
      <span id={activeId} hidden>
        {t("sheet.active")}
      </span>
      <DialogContent title={title} layout="sheet">
        {page !== undefined && (
          <Button
            variant="secondary"
            onClick={() => setPage(undefined)}
            className="h-11 shrink-0 self-start rounded-xl"
          >
            {t("sheet.back")}
          </Button>
        )}
        {shown ? (
          <FilterList
            key={shown.key}
            filter={shown}
            onChange={(value) => {
              onChange(shown.write(value));
              setPage(undefined);
            }}
          />
        ) : page === "sort" ? (
          <RadioGroup.Root
            aria-label={t("sheet.sortBy")}
            value={sort}
            className="flex flex-col"
          >
            {(filters.series ? (["series", ...sorts] as const) : sorts).map(
              (value) => (
                <RadioGroup.Item
                  key={value}
                  value={value}
                  onClick={() => {
                    onChange({ sort: sortParam(value, filters) });
                    setPage(undefined);
                  }}
                  className={cn(
                    "flex min-h-11 cursor-pointer items-center border-border border-b text-left text-base last:border-b-0",
                    value === sort && "font-semibold text-accent",
                  )}
                >
                  {t(`sort.${value}`)}
                </RadioGroup.Item>
              ),
            )}
          </RadioGroup.Root>
        ) : (
          <>
            <div className="flex flex-col">
              {all
                .filter((filter) => filter.visible)
                .map((filter) => (
                  <SheetRow
                    key={filter.key}
                    label={filter.label}
                    onClick={() => setPage(filter.key)}
                  >
                    {filter.chosen ?? filter.anyLabel}
                  </SheetRow>
                ))}
              <SheetRow
                label={t("sheet.sortBy")}
                onClick={() => setPage("sort")}
              >
                {t(`sort.${sort}`)}
              </SheetRow>
            </div>
            <div className="mt-1 grid grid-cols-2 gap-2">
              <Button
                variant="secondary"
                onClick={reset}
                className="h-12 rounded-xl text-base"
              >
                {t("sheet.reset")}
              </Button>
              <Button
                onClick={() => setOpen(false)}
                className="h-12 rounded-xl text-base"
              >
                {t("sheet.done")}
              </Button>
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}

function SheetRow({
  label,
  onClick,
  children,
}: {
  label: string;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex min-h-12 cursor-pointer items-center justify-between gap-4 border-border border-b text-left text-base last:border-b-0"
    >
      <span>{label}</span>
      <span className="flex min-w-0 items-center gap-1 text-ink-muted">
        <span className="truncate">{children}</span>
        <ChevronRight aria-hidden size={16} className="shrink-0" />
      </span>
    </button>
  );
}

/**
 * A filter's list in a sheet or popup; the long ones can be searched from
 * `searchFrom` values on.
 */
function FilterList({
  filter,
  onChange,
}: {
  filter: Filter;
  onChange: (value: string | undefined) => void;
}) {
  const { t } = useTranslation(["library", "genres", "series", "locations"]);
  const format = useFormat();
  const [search, setSearch] = useState("");

  if (!picked.includes(filter.key)) {
    return (
      <OptionList
        label={filter.label}
        value={filter.value}
        anyLabel={filter.anyLabel}
        anyCount={filter.anyCount}
        options={filter.options}
        onChange={onChange}
      />
    );
  }
  const searchable = filter.options.length >= searchFrom;
  const value = filter.value ?? "";
  if (filter.places) {
    const counts = new Map(
      filter.options.map((o) => [o.value, format.number(o.count)]),
    );
    const notPlaced = filter.options.find((o) => o.value === "none");
    return (
      <PlaceList
        label={filter.label}
        places={filter.places}
        chosen={value}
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
        searchable={searchable}
        onChoose={(id) => onChange(id || undefined)}
      />
    );
  }
  const texts =
    filter.key === "genre"
      ? { find: t("genres:find"), none: t("genres:noneFound") }
      : filter.key === "narrator"
        ? { find: t("sheet.findNarrator"), none: t("narrator.noneFound") }
        : { find: t("sheet.findSeries"), none: t("series:noneFound") };
  const item = (option: Omit<Option, "count"> & { count: number }) => ({
    key: option.value,
    label: option.label,
    count: format.number(option.count),
    selected: option.value === value,
    choose: () => onChange(option.value || undefined),
  });
  const searching = search.trim() !== "";
  const found = findOptions(filter.options, search);
  const any = { value: "", label: filter.anyLabel, count: filter.anyCount };
  return (
    <PickList
      label={filter.label}
      search={
        searchable
          ? {
              label: texts.find,
              value: search,
              onChange: setSearch,
            }
          : undefined
      }
      groups={[{ items: (searching ? found : [any, ...found]).map(item) }]}
      empty={searching && found.length === 0 ? texts.none : undefined}
    />
  );
}
