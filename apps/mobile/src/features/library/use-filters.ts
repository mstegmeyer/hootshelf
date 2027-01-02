import { type Facet, listedOptions, offersChoice } from "@hootshelf/core";
import { useSyncExternalStore } from "react";
import { useTranslation } from "react-i18next";
import { listGenres } from "../../data/genres.ts";
import { type LibraryQuery, libraryChoices } from "../../data/library.ts";
import { listLocations } from "../../data/locations.ts";
import { readOnce } from "../../data/read-once.ts";
import { listSeries } from "../../data/series.ts";
import { useLocalData } from "../../use-local-data.ts";
import { heldBook } from "../books/removal.ts";
import { useGenreName } from "../genres/genre-name.ts";
import { useSession } from "../session/session.ts";
import { heldDeletions } from "../sync/held.ts";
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
  /** The place a place is inside of. */
  parentId?: string | null;
};

export type Filter = {
  key: FilterKey;
  label: string;
  /** How many books there are without it. */
  anyCount: number;
  value: string | undefined;
  /** The chosen value's name. */
  chosen: string | undefined;
  options: FilterOption[];
  /** Whether it would narrow the library, or is set. */
  visible: boolean;
  choose: (value: string | undefined) => void;
};

const readChoices = readOnce((db, userId: string, going: string) =>
  libraryChoices(db, userId, going ? going.split(",") : []),
);

const bookKey = heldBook("");

/** The ids of the books about to go, as a text that changes only with them. */
const booksGoing = () =>
  [...heldDeletions.keys()]
    .filter((key) => key.startsWith(bookKey))
    .map((key) => key.slice(bookKey.length))
    .join();

/**
 * The Library's filters with what each has to offer. They go by the whole
 * library and not by the other filters: a tap then leaves every chip where it
 * is, and costs no more than reading the list.
 */
export function useFilters(): Record<FilterKey, Filter> {
  const { t, i18n } = useTranslation(["library", "genres", "series", "common"]);
  const query = useLibraryQuery();
  const userId = useSession().user?.id ?? "";
  const genreName = useGenreName();
  const collator = new Intl.Collator(i18n.resolvedLanguage);
  const going = useSyncExternalStore(heldDeletions.subscribe, booksGoing);
  const choices = useLocalData((db) => readChoices(db, userId, going));
  const locations = useLocalData(listLocations);
  const genres = useLocalData(listGenres)
    .map((genre) => ({ value: genre.id, label: genreName(genre) }))
    .sort((a, b) => collator.compare(a.label, b.label));
  const series = useLocalData(listSeries);
  // A narrator is only a name, so the counts are what lists them.
  const narrators = new Set(choices.narrator.options.map((o) => o.value));
  if (query.narrator) narrators.add(query.narrator);

  const filter = (
    key: FilterKey,
    facet: Facet,
    label: string,
    values: Omit<FilterOption, "count">[],
  ): Filter => {
    const value = query[key];
    return {
      key,
      label,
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
    choices.narrator,
    t("narrator.label"),
    [...narrators]
      .sort(collator.compare)
      .map((name) => ({ value: name, label: name })),
  );
  // There once the library has a narrator, also where all books have the same.
  narrator.visible =
    narrator.value !== undefined || narrator.options.length > 0;

  return {
    locationId: filter("locationId", choices.location, t("location.label"), [
      ...locations.map((node) => ({
        value: node.id,
        label: node.name,
        parentId: node.parentId,
      })),
      { value: "none", label: t("location.none") },
    ]),
    genre: filter("genre", choices.genre, t("genres:genre"), [
      ...genres,
      { value: "none", label: t("genres:none") },
    ]),
    reading: filter(
      "reading",
      choices.reading,
      t("reading.label"),
      readingFilters.map((value) => ({
        value,
        label: value === "none" ? t("chips.unread") : t(`reading.${value}`),
      })),
    ),
    format: filter(
      "format",
      choices.format,
      t("format.label"),
      formats.map((value) => ({ value, label: t(`chips.${value}`) })),
    ),
    series: filter(
      "series",
      choices.series,
      t("series:series"),
      series.map((s) => ({ value: s.id, label: s.name })),
    ),
    narrator,
    availability: filter(
      "availability",
      choices.availability,
      t("common:nav.loans"),
      [{ value: "lent", label: t("chips.lent") }],
    ),
  };
}
