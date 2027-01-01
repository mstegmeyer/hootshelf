import { type Facet, listedOptions, offersChoice } from "@hootshelf/core";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { FormatIcon } from "../books/format-icon";
import { useHeldBooks } from "../books/use-held-books";
import { genresQuery, useSortedGenres } from "../genres/queries";
import { type LocationNode, locationsQuery } from "../locations/queries";
import { useSeries } from "../series/queries";
import { fittingCount } from "./filtered-books";
import { facetsQuery } from "./queries";
import {
  type FilterKey,
  formats,
  type LibraryFilters,
  type LibrarySearch,
  readingFilters,
} from "./search";

export type Option = {
  value: string;
  label: string;
  count: number;
  /** Stands before the words. */
  icon?: ReactNode;
};

export type Filter = {
  key: FilterKey;
  label: string;
  anyLabel: string;
  anyCount: number;
  value: string | undefined;
  /** The chosen value's name. */
  chosen: string | undefined;
  options: Option[];
  /** The chosen place or genre was deleted, as an old link may have it. */
  gone?: boolean;
  /** The places among the options, for their tree. */
  places?: LocationNode[];
  visible: boolean;
  write: (value: string | undefined) => Partial<LibrarySearch>;
};

/**
 * The Library's filters with what each offers now: only values that have
 * books, with their counts, and only filters that would narrow the list.
 * `fitting` is how many books all of them leave, once that is known. What was
 * `offered` before stays, so that nothing moves away from under a finger.
 */
export function useFilters(filters: LibraryFilters, offered: Filter[] = []) {
  const { t } = useTranslation(["library", "genres", "series"]);
  const { data: facets, isPlaceholderData } = useQuery({
    ...facetsQuery(filters, useHeldBooks()),
    placeholderData: keepPreviousData,
  });
  const locationsAnswer = useQuery(locationsQuery);
  const locations = locationsAnswer.data ?? [];
  const allSeries = useSeries();
  const genres = useSortedGenres();
  const { isSuccess: hasGenres } = useQuery(genresQuery);
  const { i18n } = useTranslation();

  const filter = <K extends FilterKey>(
    key: K,
    label: string,
    anyLabel: string,
    values: Omit<Option, "count">[],
    write: (value: string | undefined) => Partial<LibrarySearch>,
    /** What to call a chosen value that is not there, once that is known. */
    goneLabel?: string | false,
  ): Filter => {
    const facet: Facet | undefined = facets?.[key];
    const value = filters[key];
    const gone = Boolean(
      value && goneLabel && !values.some((option) => option.value === value),
    );
    if (value && goneLabel && gone) {
      values = [...values, { value, label: goneLabel }];
    }
    const before = offered.find((filter) => filter.key === key);
    const was = new Set(before?.options.map((option) => option.value));
    const listed = new Map(
      listedOptions(values, facet, value).map((o) => [o.value, o]),
    );
    return {
      key,
      label,
      anyLabel,
      anyCount: facet?.any ?? 0,
      value,
      chosen: values.find((option) => option.value === value)?.label,
      options: values.flatMap((option): Option[] => {
        const now = listed.get(option.value);
        if (now) return [now];
        return was.has(option.value) ? [{ ...option, count: 0 }] : [];
      }),
      visible: before?.visible || offersChoice(facet, value),
      write,
      gone,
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
  const narrators = new Set(
    [
      ...(facets?.narrator.options ?? []),
      ...(offered.find((filter) => filter.key === "narrator")?.options ?? []),
    ].map((option) => option.value),
  );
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
    locationsAnswer.isSuccess && t("location.gone"),
  );
  location.places = locations.filter((node) =>
    location.options.some((option) => option.value === node.id),
  );
  // The tree lists places only: one that is gone stands there too.
  if (location.gone && location.value) {
    const name = t("location.gone");
    location.places.push({
      id: location.value,
      parentId: null,
      name,
      path: [name],
    } as LocationNode);
  }

  const all = [
    location,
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
    filter(
      "genre",
      t("genres:genre"),
      t("anyGenre"),
      [
        ...genres.map((genre) => ({ value: genre.id, label: genre.label })),
        { value: "none", label: t("genres:none") },
      ],
      (genre) => ({ genre }),
      hasGenres && t("genres:gone"),
    ),
    series,
    narrator,
  ];
  return {
    all,
    fitting: facets && fittingCount(filters, facets),
    /** `fitting` is still that of the filters before. */
    isStale: isPlaceholderData,
  };
}
