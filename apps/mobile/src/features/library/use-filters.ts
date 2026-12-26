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
  type FilterKey,
  formats,
  readingFilters,
  useLibraryQuery,
} from "./library-query.ts";

export type FilterOption = {
  value: string;
  label: string;
  count: number;
  /** A format's pictogram before the words. */
  format?: (typeof formats)[number];
  /** The place a place is inside of. */
  parentId?: string | null;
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
  // A narrator is only a name, so the counts are what lists them.
  const narrators = new Set(facets.narrator.options.map((o) => o.value));
  if (query.narrator) narrators.add(query.narrator);

  const filter = (
    key: FilterKey,
    facet: Facet,
    label: string,
    anyLabel: string,
    values: Omit<FilterOption, "count">[],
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

  const narrator = filter(
    "narrator",
    facets.narrator,
    t("narrator.label"),
    t("narrator.any"),
    [...narrators]
      .sort(collator.compare)
      .map((name) => ({ value: name, label: name })),
  );
  // There once the library has a narrator, also where all books have the same.
  narrator.visible =
    narrator.value !== undefined || narrator.options.length > 0;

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
          parentId: node.parentId,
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
    filter(
      "series",
      facets.series,
      t("series:series"),
      t("series:any"),
      series.map((s) => ({ value: s.id, label: s.name })),
    ),
    narrator,
  ];
}
