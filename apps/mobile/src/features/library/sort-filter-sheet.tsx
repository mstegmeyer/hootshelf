import { findOptions, searchFrom } from "@hootshelf/core";
import { router, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useFormat } from "../../format.ts";
import { themed, useThemed } from "../../use-colors.ts";
import { NoFold, PlaceTree } from "../locations/place-tree.tsx";
import { readableColumn, sheetMargin } from "../shell/layout.ts";
import { ListRow, NoneFound } from "../shell/list-row.tsx";
import { SearchField } from "../shell/search-field.tsx";
import { useSheetSides } from "../shell/side-space.tsx";
import { titleFont } from "../shell/title-font.ts";
import {
  chooseSort,
  currentSort,
  sortChoices,
  useLibraryQuery,
} from "./library-query.ts";
import { type Filter, useFilters } from "./use-filters.ts";

/** The list that a chip of the Library opens: a filter's values, or the sorts. */
export function SortFilterSheet() {
  const styles = useThemed(themedStyles);
  const { t } = useTranslation("library");
  const params = useLocalSearchParams<{ filter?: string }>();
  const query = useLibraryQuery();
  const shown = useFilters().find((filter) => filter.key === params.filter);
  const insets = useSafeAreaInsets();
  const sides = useSheetSides(sheetMargin);
  const sort = currentSort(query);

  return (
    <ScrollView
      contentContainerStyle={[
        styles.content,
        sides,
        { paddingBottom: insets.bottom + 16 },
      ]}
      automaticallyAdjustKeyboardInsets
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="on-drag"
    >
      <Text style={styles.title} accessibilityRole="header">
        {shown?.label ?? t("sheet.sortBy")}
      </Text>
      {shown ? (
        <FilterList
          key={shown.key}
          filter={shown}
          onChoose={(value) => {
            shown.choose(value);
            router.back();
          }}
        />
      ) : (
        <View
          accessibilityRole="radiogroup"
          accessibilityLabel={t("sheet.sortBy")}
        >
          {sortChoices(query).map((value) => (
            <ListRow
              key={value}
              label={t(`sort.${value}`)}
              selected={value === sort}
              onPress={() => {
                chooseSort(value);
                router.back();
              }}
            />
          ))}
        </View>
      )}
    </ScrollView>
  );
}

/** The filters whose values can be searched, with what says so. */
const searchable = {
  locationId: ["locations:find", "locations:noneFound"],
  genre: ["genres:find", "genres:noneFound"],
  series: ["library:sheet.findSeries", "series:noneFound"],
  narrator: ["library:sheet.findNarrator", "library:narrator.noneFound"],
} as const;

/** A filter's values with their counts; places are a tree. */
function FilterList({
  filter,
  onChoose,
}: {
  filter: Filter;
  onChoose: (value: string | undefined) => void;
}) {
  const { t } = useTranslation(["library", "locations", "genres", "series"]);
  const format = useFormat();
  const [search, setSearch] = useState("");
  const searching = search.trim() !== "";
  const texts =
    filter.key === "reading" || filter.key === "format"
      ? undefined
      : searchable[filter.key];
  const isTree = filter.key === "locationId";
  const places = isTree
    ? filter.options
        .filter((option) => option.value !== "none")
        .map((option) => ({
          id: option.value,
          parentId: option.parentId ?? null,
          name: option.label,
          detail: format.number(option.count),
        }))
    : [];
  // Under the tree of places only "No location" is left.
  const listed = isTree
    ? filter.options.filter((option) => !searching && option.value === "none")
    : findOptions(filter.options, search);

  return (
    <>
      {texts && filter.options.length >= searchFrom && (
        <SearchField label={t(texts[0])} onChangeText={setSearch} />
      )}
      <View accessibilityRole="radiogroup" accessibilityLabel={filter.label}>
        {!searching && (
          <ListRow
            label={filter.anyLabel}
            detail={format.number(filter.anyCount)}
            selected={filter.value === undefined}
            aside={isTree && <NoFold />}
            onPress={() => onChoose(undefined)}
          />
        )}
        {isTree && (
          <PlaceTree
            places={places}
            value={filter.value}
            search={search}
            onChoose={onChoose}
          />
        )}
        {listed.map((option) => (
          <ListRow
            key={option.value}
            label={option.label}
            detail={format.number(option.count)}
            format={option.format}
            selected={filter.value === option.value}
            line={isTree ? "above" : "below"}
            aside={isTree && <NoFold />}
            onPress={() => onChoose(option.value)}
          />
        ))}
        {texts && !isTree && searching && listed.length === 0 && (
          <NoneFound>{t(texts[1])}</NoneFound>
        )}
      </View>
    </>
  );
}

const themedStyles = themed((colors) =>
  StyleSheet.create({
    content: {
      ...readableColumn,
      paddingTop: 24,
      paddingHorizontal: 20,
      gap: 12,
    },
    title: {
      ...titleFont,
      fontSize: 24,
      lineHeight: 30,
      color: colors.ink,
    },
  }),
);
