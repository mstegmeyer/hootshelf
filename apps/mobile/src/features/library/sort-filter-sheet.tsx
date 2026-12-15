import { router } from "expo-router";
import { useTranslation } from "react-i18next";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { listGenres } from "../../data/genres.ts";
import { listSeries } from "../../data/series.ts";
import { colors, fonts } from "../../theme.ts";
import { useLocalData } from "../../use-local-data.ts";
import { PrimaryButton, SecondaryButton } from "../connect/form-controls.tsx";
import { useGenreName } from "../genres/genre-name.ts";
import { readableColumn } from "../shell/layout.ts";
import {
  availabilities,
  changeLibraryQuery,
  formats,
  readingFilters,
  sorts,
  useLibraryQuery,
} from "./library-query.ts";
import { Pill } from "./pill.tsx";

/** The Library's sort and filters, as the web's sheet at phone width. */
export function SortFilterSheet() {
  const { t, i18n } = useTranslation(["library", "genres", "series"]);
  const query = useLibraryQuery();
  const insets = useSafeAreaInsets();
  const genreName = useGenreName();
  const collator = new Intl.Collator(i18n.resolvedLanguage);
  const genres = useLocalData(listGenres)
    .map((genre) => ({ value: genre.id, label: genreName(genre) }))
    .sort((a, b) => collator.compare(a.label, b.label));
  const seriesOptions = useLocalData(listSeries)
    .filter((s) => s.bookCount > 0 || s.id === query.series)
    .map((s) => ({ value: s.id, label: s.name }));

  return (
    <ScrollView
      contentContainerStyle={[
        styles.content,
        { paddingBottom: insets.bottom + 16 },
      ]}
    >
      <Text style={styles.title} accessibilityRole="header">
        {t("sheet.title")}
      </Text>
      <Choices
        label={t("sheet.sortBy")}
        value={query.sort}
        options={(query.series ? (["series", ...sorts] as const) : sorts).map(
          (value) => ({
            // Under a series no sort is the order by number, so "Recently
            // added" is sent; elsewhere it is no sort.
            value:
              value === "series" || (value === "added" && !query.series)
                ? undefined
                : value,
            label: t(`sort.${value}`),
          }),
        )}
        onChange={(sort) => changeLibraryQuery({ sort })}
      />
      <Choices
        label={t("format.label")}
        value={query.format}
        options={[
          { value: undefined, label: t("format.any") },
          ...formats.map((value) => ({ value, label: t(`format.${value}`) })),
        ]}
        onChange={(format) => changeLibraryQuery({ format })}
      />
      <Choices
        label={t("availability.label")}
        value={query.availability}
        options={[
          { value: undefined, label: t("availability.any") },
          ...availabilities.map((value) => ({
            value,
            label: t(`availability.${value}`),
          })),
        ]}
        onChange={(availability) => changeLibraryQuery({ availability })}
      />
      <Choices
        label={t("reading.label")}
        value={query.reading}
        options={[
          { value: undefined, label: t("reading.any") },
          ...readingFilters.map((value) => ({
            value,
            label: t(`reading.${value}`),
          })),
        ]}
        onChange={(reading) => changeLibraryQuery({ reading })}
      />
      <Choices
        label={t("genres:genre")}
        value={query.genre}
        options={[
          { value: undefined, label: t("anyGenre") },
          { value: "none", label: t("genres:none") },
          ...genres,
        ]}
        onChange={(genre) => changeLibraryQuery({ genre })}
      />
      {seriesOptions.length > 0 && (
        <Choices
          label={t("series:series")}
          value={query.series}
          options={[
            { value: undefined, label: t("series:any") },
            ...seriesOptions,
          ]}
          onChange={(series) => changeLibraryQuery({ series })}
        />
      )}
      <View style={styles.buttons}>
        <View style={styles.button}>
          <SecondaryButton
            label={t("sheet.reset")}
            onPress={() =>
              changeLibraryQuery({
                sort: undefined,
                format: undefined,
                availability: undefined,
                reading: undefined,
                genre: undefined,
                series: undefined,
              })
            }
          />
        </View>
        <View style={styles.button}>
          <PrimaryButton
            label={t("sheet.done")}
            onPress={() => router.back()}
          />
        </View>
      </View>
    </ScrollView>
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
  return (
    <View
      style={styles.choices}
      accessibilityRole="radiogroup"
      accessibilityLabel={label}
    >
      <Text style={styles.label}>{label}</Text>
      <View style={styles.options}>
        {options.map((option) => (
          <Pill
            key={option.label}
            label={option.label}
            role="radio"
            pressed={option.value === value}
            onPress={() => onChange(option.value)}
          />
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  content: {
    ...readableColumn,
    paddingTop: 24,
    paddingHorizontal: 20,
    gap: 12,
  },
  title: {
    fontFamily: fonts.title,
    fontSize: 24,
    lineHeight: 30,
    color: colors.ink,
  },
  choices: { gap: 4 },
  label: {
    fontSize: 13,
    lineHeight: 18,
    fontWeight: "600",
    color: colors.ink,
  },
  options: { flexDirection: "row", flexWrap: "wrap", columnGap: 8 },
  buttons: { flexDirection: "row", gap: 8, marginTop: 4 },
  button: { flex: 1 },
});
