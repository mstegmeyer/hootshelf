import { fold } from "@hootshelf/core";
import { router, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useFormat } from "../../format.ts";
import { themed, useColors, useThemed } from "../../use-colors.ts";
import { readableColumn } from "../shell/layout.ts";
import { titleFont } from "../shell/title-font.ts";
import {
  chooseSort,
  currentSort,
  sortChoices,
  useLibraryQuery,
} from "./library-query.ts";
import { OptionRow } from "./option-row.tsx";
import { type Filter, useFilters } from "./use-filters.ts";

/** From how many series their list can be searched. */
const searchFrom = 8;

/** The list that a chip of the Library opens: a filter's values, or the sorts. */
export function SortFilterSheet() {
  const styles = useThemed(themedStyles);
  const { t } = useTranslation("library");
  const params = useLocalSearchParams<{ filter?: string }>();
  const query = useLibraryQuery();
  const shown = useFilters().find((filter) => filter.key === params.filter);
  const insets = useSafeAreaInsets();
  const sort = currentSort(query);

  return (
    <ScrollView
      contentContainerStyle={[
        styles.content,
        { paddingBottom: insets.bottom + 16 },
      ]}
      keyboardShouldPersistTaps="handled"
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
            <OptionRow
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

/** A filter's values with their counts; many series can be searched. */
function FilterList({
  filter,
  onChoose,
}: {
  filter: Filter;
  onChoose: (value: string | undefined) => void;
}) {
  const colors = useColors();
  const styles = useThemed(themedStyles);
  const { t } = useTranslation("library");
  const format = useFormat();
  const [text, setText] = useState("");
  const wanted = fold(text.trim());
  return (
    <>
      {filter.key === "series" && filter.options.length >= searchFrom && (
        <TextInput
          accessibilityLabel={t("sheet.findSeries")}
          placeholder={t("sheet.findSeries")}
          placeholderTextColor={colors.control}
          value={text}
          onChangeText={setText}
          autoCapitalize="none"
          autoCorrect={false}
          style={styles.search}
        />
      )}
      <View accessibilityRole="radiogroup" accessibilityLabel={filter.label}>
        <OptionRow
          label={filter.anyLabel}
          detail={format.number(filter.anyCount)}
          selected={filter.value === undefined}
          onPress={() => onChoose(undefined)}
        />
        {filter.options
          .filter((option) => fold(option.label).includes(wanted))
          .map((option) => (
            <OptionRow
              key={option.value}
              label={option.label}
              detail={format.number(option.count)}
              depth={option.depth}
              format={option.format}
              selected={filter.value === option.value}
              onPress={() => onChoose(option.value)}
            />
          ))}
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
    search: {
      minHeight: 44,
      paddingHorizontal: 12,
      borderRadius: 10,
      backgroundColor: colors.segmentTrack,
      fontSize: 16,
      color: colors.ink,
    },
  }),
);
