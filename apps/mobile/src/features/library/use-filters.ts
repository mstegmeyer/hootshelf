import { type Facet, listedOptions, offersChoice } from "@hootshelf/core";
import { useTranslation } from "react-i18next";
import { listGenres } from "../../data/genres.ts";
import { type LibraryQuery, libraryFacets } from "../../data/library.ts";
import { listLocations } from "../../data/locations.ts";
import { listSeries } from "../../data/series.ts";
import { useLocalData } from "../../use-local-data.ts";
import { useGenreName } from "../genres/genre-name.ts";
import { useSession } from "../session/session.ts";
import {
  changeLibraryQuery,
  formats,
  readingFilters,
  useLibraryQuery,
} from "./library-query.ts";

export const filterKeys = [
  "locationId",
  "genre",
  "reading",
  "format",
  "series",
] as const;
export type FilterKey = (typeof filterKeys)[number];

export type FilterOption = {
  value: string;
  label: string;
  count: number;
  /** A format's pictogram before the words. */
  format?: (typeof formats)[number];
  /** How far inside other places a place is. */
  depth?: number;
};

export type Filter = {
  key: FilterKey;
  label: string;
  anyLabel: string;
  anyCount: number;
  value: string | undefined;
  /** The chosen value's name. */
  chosen: string | undefined;
  options: FilterOption[];
  /** Whether it would narrow the list, or is set. */
  visible: boolean;
  choose: (value: string | undefined) => void;
};

/**
 * The Library's filters with what each offers now, as on the web: only values
 * that have books, with their counts.
 */
export function useFilters(): Filter[] {
  const { t, i18n } = useTranslation(["library", "genres", "series"]);
  const query = useLibraryQuery();
  const user = useSession().user;
  const genreName = useGenreName();
  const collator = new Intl.Collator(i18n.resolvedLanguage);
  const facets = useLocalData((db) => libraryFacets(db, user?.id ?? "", query));
  const locations = useLocalData(listLocations);
  const genres = useLocalData(listGenres)
    .map((genre) => ({ value: genre.id, label: genreName(genre) }))
    .sort((a, b) => collator.compare(a.label, b.label));
  const series = useLocalData(listSeries);

  const filter = (
    key: FilterKey,
    facet: Facet,
    label: string,
    anyLabel: string,
    values: { value: string; label: string; depth?: number }[],
  ): Filter => {
    const value = query[key];
    return {
      key,
      label,
      anyLabel,
      anyCount: facet.any,
      value,
      chosen: values.find((option) => option.value === value)?.label,
      options: listedOptions(values, facet, value),
      visible: offersChoice(facet, value),
      choose: (next) =>
        changeLibraryQuery({ [key]: next } as Partial<LibraryQuery>),
    };
  };

  const seriesFilter = filter(
    "series",
    facets.series,
    t("series:series"),
    t("series:any"),
    series.map((s) => ({ value: s.id, label: s.name })),
  );
  // Narrowing is not the point of a series: it also sorts by number.
  seriesFilter.visible = seriesFilter.options.length > 0;

  return [
    filter(
      "locationId",
      facets.location,
      t("location.label"),
      t("location.any"),
      [
        ...locations.map((node) => ({
          value: node.id,
          label: node.name,
          depth: node.path.length - 1,
        })),
        { value: "none", label: t("location.none") },
      ],
    ),
    filter("genre", facets.genre, t("genres:genre"), t("anyGenre"), [
      ...genres,
      { value: "none", label: t("genres:none") },
    ]),
    filter(
      "reading",
      facets.reading,
      t("reading.label"),
      t("reading.any"),
      readingFilters.map((value) => ({ value, label: t(`reading.${value}`) })),
    ),
    filter(
      "format",
      facets.format,
      t("format.label"),
      t("format.any"),
      formats.map((value) => ({
        value,
        label: t(`format.${value}`),
        format: value,
      })),
    ),
    seriesFilter,
  ];
}
