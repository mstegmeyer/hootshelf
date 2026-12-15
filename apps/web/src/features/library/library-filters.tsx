import { useQuery } from "@tanstack/react-query";
import { ChevronDown, SlidersHorizontal } from "lucide-react";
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
import { cn } from "../../lib/cn";
import { useSortedGenres } from "../genres/queries";
import { formatPath, type LocationNode } from "../locations/queries";
import { type Series, seriesQuery } from "../series/queries";
import {
  availabilities,
  formats,
  type LibraryFilters,
  type LibrarySearch,
  type LibrarySort,
  readingFilters,
  sortParam,
  sorts,
} from "./search";

type FilterDefinition = {
  key: keyof LibraryFilters;
  label: string;
  anyLabel: string;
  options: { value: string; label: string }[];
  read: (filters: LibraryFilters) => string | undefined;
  write: (value: string | undefined) => Partial<LibrarySearch>;
};

function defineFilter<T extends string>(def: {
  key: keyof LibraryFilters;
  label: string;
  anyLabel: string;
  options: { value: T; label: string }[];
  read: (filters: LibraryFilters) => T | undefined;
  write: (value: T | undefined) => Partial<LibrarySearch>;
}): FilterDefinition {
  return {
    key: def.key,
    label: def.label,
    anyLabel: def.anyLabel,
    options: def.options,
    read: def.read,
    write: (value) =>
      def.write(def.options.find((option) => option.value === value)?.value),
  };
}

/** "No genre", then the genres alphabetically. */
function useGenreOptions() {
  const { t } = useTranslation("genres");
  return [
    { value: "none", label: t("none") },
    ...useSortedGenres().map((genre) => ({
      value: genre.id,
      label: genre.label,
    })),
  ];
}

/** An empty series stays listed, marked, so that it can be reached to delete it. */
function useSeriesOptions() {
  const { t } = useTranslation("series");
  const { data: allSeries = [] } = useQuery(seriesQuery);
  return allSeries.map((s) => ({
    value: s.id,
    label: s.bookCount === 0 ? t("noBooks", { name: s.name }) : s.name,
  }));
}

function useFilterDefinitions(): FilterDefinition[] {
  const { t } = useTranslation(["library", "genres", "series"]);
  const genreOptions = useGenreOptions();
  const seriesOptions = useSeriesOptions();
  return [
    defineFilter({
      key: "format",
      label: t("format.label"),
      anyLabel: t("format.any"),
      options: formats.map((value) => ({ value, label: t(`format.${value}`) })),
      read: (filters) => filters.format,
      write: (format) => ({ format }),
    }),
    defineFilter({
      key: "availability",
      label: t("availability.label"),
      anyLabel: t("availability.any"),
      options: availabilities.map((value) => ({
        value,
        label: t(`availability.${value}`),
      })),
      read: (filters) => filters.availability,
      write: (availability) => ({ availability }),
    }),
    defineFilter({
      key: "reading",
      label: t("reading.label"),
      anyLabel: t("reading.any"),
      options: readingFilters.map((value) => ({
        value,
        label: t(`reading.${value}`),
      })),
      read: (filters) => filters.reading,
      write: (reading) => ({ reading }),
    }),
    defineFilter({
      key: "genre",
      label: t("genres:genre"),
      anyLabel: t("anyGenre"),
      options: genreOptions,
      read: (filters) => filters.genre,
      write: (genre) => ({ genre }),
    }),
    defineFilter({
      key: "series",
      label: t("series:series"),
      anyLabel: t("series:any"),
      options: seriesOptions,
      read: (filters) => filters.series,
      write: (series) => ({ series }),
    }),
  ];
}

export function LibraryFilterBar({
  filters,
  places,
  selectedLocation,
  selectedSeries,
  totalBooks,
  onChange,
}: {
  filters: LibraryFilters;
  places: LocationNode[];
  selectedLocation?: LocationNode;
  selectedSeries?: Series;
  totalBooks?: number;
  onChange: (changes: Partial<LibrarySearch>) => void;
}) {
  const { t } = useTranslation("library");
  const filterDefs = useFilterDefinitions();

  return (
    <div className="-mx-4 mb-4 flex gap-2 overflow-x-auto px-4 [scrollbar-width:none] md:mx-0 md:mb-6 md:flex-wrap md:items-center md:overflow-visible md:px-0">
      <Pill
        pressed={!filters.location}
        count={totalBooks}
        onClick={() => onChange({ location: undefined })}
      >
        <span className="md:hidden">{t("all")}</span>
        <span className="hidden md:inline">{t("allPlaces")}</span>
      </Pill>
      {places.map((place) => (
        <Pill
          key={place.id}
          pressed={filters.location === place.id}
          count={place.bookCount}
          countOnPhone={false}
          onClick={() => onChange({ location: place.id })}
        >
          {place.name}
        </Pill>
      ))}
      {selectedLocation?.parentId && (
        <Pill pressed onClick={() => onChange({ location: undefined })}>
          {formatPath(selectedLocation.path)}
        </Pill>
      )}
      {selectedSeries && (
        <span className="md:hidden">
          <Pill pressed onClick={() => onChange({ series: undefined })}>
            {selectedSeries.name}
          </Pill>
        </span>
      )}
      <span className="md:hidden">
        <Pill
          pressed={filters.availability === "lent"}
          onClick={() =>
            onChange({
              availability:
                filters.availability === "lent" ? undefined : "lent",
            })
          }
        >
          {t("lentOutFilter")}
        </Pill>
      </span>
      <span className="md:hidden">
        <Pill
          pressed={filters.format === "ebook"}
          onClick={() =>
            onChange({
              format: filters.format === "ebook" ? undefined : "ebook",
            })
          }
        >
          {t("ebooksFilter")}
        </Pill>
      </span>
      <span className="md:hidden">
        <Pill
          pressed={filters.format === "audiobook"}
          onClick={() =>
            onChange({
              format: filters.format === "audiobook" ? undefined : "audiobook",
            })
          }
        >
          {t("audiobooksFilter")}
        </Pill>
      </span>
      <span
        aria-hidden
        className="mx-2 hidden h-5 w-px bg-border-strong md:block"
      />
      <div className="hidden gap-2 md:flex">
        {filterDefs.map((filter) => {
          const value = filter.read(filters);
          if (filter.options.length === 0 && !value) return null;
          return (
            <FilterMenu
              key={filter.key}
              label={filter.label}
              value={value}
              options={filter.options}
              anyLabel={filter.anyLabel}
              onChange={(next) => onChange(filter.write(next))}
            />
          );
        })}
      </div>
      <div className="ml-auto hidden md:block">
        <SortMenu
          value={filters.sort ?? (filters.series ? "series" : "added")}
          inSeries={Boolean(filters.series)}
          onChange={(sort) => onChange({ sort: sortParam(sort, filters) })}
        />
      </div>
    </div>
  );
}

const pillClass =
  "flex h-[34px] items-center gap-1.5 whitespace-nowrap rounded-full border px-3.5 font-medium text-sm md:text-[13px]";
const pillState = (active: boolean) =>
  active
    ? "border-ink bg-ink text-on-ink"
    : "border-control bg-surface text-ink hover:bg-ground";

function Pill({
  pressed,
  count,
  countOnPhone = true,
  onClick,
  children,
}: {
  pressed: boolean;
  count?: number;
  countOnPhone?: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={pressed}
      onClick={onClick}
      className="flex h-11 shrink-0 cursor-pointer items-center md:h-auto"
    >
      <span className={cn(pillClass, pillState(pressed))}>
        {children}
        {count !== undefined && (
          <span
            className={cn(
              pressed ? "text-on-ink/80" : "text-ink-muted",
              !countOnPhone && "hidden md:inline",
            )}
          >
            {count}
          </span>
        )}
      </span>
    </button>
  );
}

function FilterMenu<T extends string>({
  label,
  value,
  options,
  anyLabel,
  onChange,
}: {
  label: string;
  value: T | undefined;
  options: { value: T; label: string }[];
  anyLabel: string;
  onChange: (value: T | undefined) => void;
}) {
  const current = options.find((option) => option.value === value);
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        className={cn(
          pillClass,
          pillState(Boolean(current)),
          "cursor-pointer pr-2.5",
        )}
      >
        {current ? `${label}: ${current.label}` : label}
        <ChevronDown aria-hidden size={14} />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start">
        <DropdownMenuRadioGroup
          value={value ?? ""}
          onValueChange={(next) =>
            onChange(options.find((o) => o.value === next)?.value)
          }
        >
          <DropdownMenuRadioItem value="">{anyLabel}</DropdownMenuRadioItem>
          {options.map((option) => (
            <DropdownMenuRadioItem key={option.value} value={option.value}>
              {option.label}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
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

/** The phone's way to the sort and the filters of the desktop row. */
export function SortFilterSheet({
  filters,
  onChange,
}: {
  filters: LibraryFilters;
  onChange: (changes: Partial<LibrarySearch>) => void;
}) {
  const { t } = useTranslation("library");
  const filterDefs = useFilterDefinitions();
  const activeId = useId();
  const [open, setOpen] = useState(false);
  const active = Boolean(
    filters.sort || filterDefs.some((filter) => filter.read(filters)),
  );

  const reset = () => {
    const changes: Partial<LibrarySearch> = { sort: undefined };
    for (const filter of filterDefs)
      Object.assign(changes, filter.write(undefined));
    onChange(changes);
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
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
      <DialogContent
        title={t("sheet.title")}
        closeLabel={t("sheet.close")}
        layout="sheet"
      >
        <Choices
          label={t("sheet.sortBy")}
          value={filters.sort}
          options={(filters.series
            ? (["series", ...sorts] as const)
            : sorts
          ).map((value) => ({
            value: sortParam(value, filters),
            label: t(`sort.${value}`),
          }))}
          onChange={(sort) => onChange({ sort })}
        />
        {filterDefs.map((filter) => {
          const value = filter.read(filters);
          if (filter.options.length === 0 && !value) return null;
          return (
            <Choices
              key={filter.key}
              label={filter.label}
              value={value}
              options={[
                { value: undefined, label: filter.anyLabel },
                ...filter.options,
              ]}
              onChange={(next) => onChange(filter.write(next))}
            />
          );
        })}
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
      </DialogContent>
    </Dialog>
  );
}

function Choices<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T | undefined;
  options: { value: T | undefined; label: string }[];
  onChange: (value: T | undefined) => void;
}) {
  const labelId = useId();
  return (
    <div className="flex flex-col gap-1">
      <span id={labelId} className="font-semibold text-[13px] leading-[18px]">
        {label}
      </span>
      <RadioGroup.Root
        aria-labelledby={labelId}
        value={value ?? ""}
        onValueChange={(next) =>
          onChange(options.find((o) => (o.value ?? "") === next)?.value)
        }
        className="flex flex-wrap gap-x-2"
      >
        {options.map((option) => (
          <RadioGroup.Item
            key={option.label}
            value={option.value ?? ""}
            className="flex h-11 cursor-pointer items-center"
          >
            <span className={cn(pillClass, pillState(option.value === value))}>
              {option.label}
            </span>
          </RadioGroup.Item>
        ))}
      </RadioGroup.Root>
    </div>
  );
}
