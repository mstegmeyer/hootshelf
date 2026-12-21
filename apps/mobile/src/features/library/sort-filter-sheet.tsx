import { fold } from "@hootshelf/core";
import { router, useLocalSearchParams } from "expo-router";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  BackHandler,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useFormat } from "../../format.ts";
import { fonts } from "../../theme.ts";
import { themed, useColors, useThemed } from "../../use-colors.ts";
import {
  PrimaryButton,
  SecondaryButton,
  TextButton,
} from "../shell/form-controls.tsx";
import { readableColumn } from "../shell/layout.ts";
import { changeLibraryQuery, sorts, useLibraryQuery } from "./library-query.ts";
import { OptionRow } from "./option-row.tsx";
import {
  type Filter,
  type FilterKey,
  filterKeys,
  useFilters,
} from "./use-filters.ts";

/** From how many series their list can be searched. */
const searchFrom = 8;

type Page = FilterKey | "sort";

/**
 * The Library's sort and filters, as the web's sheet at phone width: a row for
 * each, which opens its list. A filter's chip opens its list alone.
 */
export function SortFilterSheet() {
  const styles = useThemed(themedStyles);
  const { t } = useTranslation("library");
  const params = useLocalSearchParams<{ filter?: string }>();
  const only = filterKeys.find((key) => key === params.filter);
  const [opened, setOpened] = useState<Page>();
  const page = only ?? opened;
  const query = useLibraryQuery();
  const filters = useFilters();
  const insets = useSafeAreaInsets();
  const sort = query.sort ?? (query.series ? "series" : "added");
  const shown = filters.find((filter) => filter.key === page);
  // A chip's list closes the sheet; a list opened from the rows goes back.
  const done = () => (only ? router.back() : setOpened(undefined));

  // Android: the back gesture leaves a list before it leaves the sheet.
  useEffect(() => {
    if (!opened) return;
    const listener = BackHandler.addEventListener("hardwareBackPress", () => {
      setOpened(undefined);
      return true;
    });
    return () => listener.remove();
  }, [opened]);

  return (
    <ScrollView
      contentContainerStyle={[
        styles.content,
        { paddingBottom: insets.bottom + 16 },
      ]}
      keyboardShouldPersistTaps="handled"
    >
      {opened && (
        <View style={styles.back}>
          <TextButton
            label={t("sheet.back")}
            onPress={() => setOpened(undefined)}
          />
        </View>
      )}
      <Text style={styles.title} accessibilityRole="header">
        {shown?.label ??
          (page === "sort" ? t("sheet.sortBy") : t("sheet.title"))}
      </Text>
      {shown ? (
        <FilterList
          key={shown.key}
          filter={shown}
          onChoose={(value) => {
            shown.choose(value);
            done();
          }}
        />
      ) : page === "sort" ? (
        <View
          accessibilityRole="radiogroup"
          accessibilityLabel={t("sheet.sortBy")}
        >
          {(query.series ? (["series", ...sorts] as const) : sorts).map(
            (value) => (
              <OptionRow
                key={value}
                label={t(`sort.${value}`)}
                selected={value === sort}
                onPress={() => {
                  // Under a series no sort is the order by number, so
                  // "Recently added" is sent; elsewhere it is no sort.
                  changeLibraryQuery({
                    sort:
                      value === "series" || (value === "added" && !query.series)
                        ? undefined
                        : value,
                  });
                  done();
                }}
              />
            ),
          )}
        </View>
      ) : (
        <>
          <View>
            {filters
              .filter((filter) => filter.visible)
              .map((filter) => (
                <OptionRow
                  key={filter.key}
                  label={filter.label}
                  detail={filter.chosen ?? filter.anyLabel}
                  onPress={() => setOpened(filter.key)}
                />
              ))}
            <OptionRow
              label={t("sheet.sortBy")}
              detail={t(`sort.${sort}`)}
              onPress={() => setOpened("sort")}
            />
          </View>
          <View style={styles.buttons}>
            <View style={styles.button}>
              <SecondaryButton
                label={t("sheet.reset")}
                onPress={() =>
                  changeLibraryQuery({
                    sort: undefined,
                    locationId: undefined,
                    format: undefined,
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
        </>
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
    back: { alignSelf: "flex-start" },
    title: {
      fontFamily: fonts.title,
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
    buttons: { flexDirection: "row", gap: 8, marginTop: 4 },
    button: { flex: 1 },
  }),
);
