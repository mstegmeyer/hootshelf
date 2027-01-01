import { findOptions, searchFrom } from "@hootshelf/core";
import { router } from "expo-router";
import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  Pressable,
  ScrollView,
  type ScrollViewInstance,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useFormat } from "../../format.ts";
import { themed, useThemed } from "../../use-colors.ts";
import { NoFold, PlaceTree } from "../locations/place-tree.tsx";
import { useCoveredHeight } from "../shell/above-keyboard.ts";
import { useAnnounce } from "../shell/announce.tsx";
import { Chevron } from "../shell/chevron.tsx";
import { ChoicePill } from "../shell/choice-pill.tsx";
import { PrimaryButton, TextButton } from "../shell/form-controls.tsx";
import { readableColumn, sheetMargin } from "../shell/layout.ts";
import { ListRow, NoneFound } from "../shell/list-row.tsx";
import { SearchField } from "../shell/search-field.tsx";
import { useSheetSides } from "../shell/side-space.tsx";
import { titleFont } from "../shell/title-font.ts";
import {
  chooseSort,
  clearFilters,
  currentSort,
  filterCount,
  sortChoices,
  toggleFilter,
  useLibraryQuery,
} from "./library-query.ts";
import { type Filter, useFilters } from "./use-filters.ts";
import { useShownBooks } from "./use-shown-books.ts";

/**
 * All filters of the Library and its sort. Each choice is in effect at once,
 * in the list behind the sheet and in the number on the button at its foot.
 */
export function SortFilterSheet() {
  const styles = useThemed(themedStyles);
  const { t } = useTranslation("library");
  const query = useLibraryQuery();
  const filters = useFilters();
  const sides = useSheetSides(sheetMargin);
  const sort = currentSort(query);
  const list = useRef<ScrollViewInstance>(null);
  const covered = useCoveredHeight(list);

  return (
    <View collapsable={false} style={styles.sheet}>
      <ScrollView
        ref={list}
        style={{ marginBottom: covered }}
        contentContainerStyle={[styles.content, sides]}
        // Or a drag down moves Android's sheet instead of the list.
        nestedScrollEnabled
        onFocus={() => showHits(list.current)}
        automaticallyAdjustKeyboardInsets
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
      >
        <View style={styles.header}>
          <Text style={styles.title} accessibilityRole="header">
            {t("chips.filter")}
          </Text>
          {filterCount(query) > 0 && (
            <TextButton label={t("clearAll")} onPress={clearFilters} />
          )}
        </View>
        <Choices filter={filters.reading} />
        <Choices filter={filters.format} />
        <Choices filter={filters.genre} />
        <Choices filter={filters.availability} />
        <FoldedList filter={filters.narrator} texts={lists.narrator} />
        <FoldedList filter={filters.series} texts={lists.series} />
        {filters.locationId.visible && (
          <View>
            <GroupTitle>{filters.locationId.label}</GroupTitle>
            <FilterList
              filter={filters.locationId}
              texts={lists.locationId}
              isTree
            />
          </View>
        )}
        <View>
          <GroupTitle>{t("sheet.sortBy")}</GroupTitle>
          <View
            accessibilityRole="radiogroup"
            accessibilityLabel={t("sheet.sortBy")}
          >
            {sortChoices(query).map((value) => (
              <ListRow
                key={value}
                label={t(`sort.${value}`)}
                selected={value === sort}
                onPress={() => chooseSort(value)}
              />
            ))}
          </View>
        </View>
        {process.env.EXPO_OS === "android" && (
          // Its foot lies over the end of the list, which needs as much room.
          <View
            style={styles.footRoom}
            pointerEvents="none"
            importantForAccessibility="no-hide-descendants"
          >
            <Foot />
          </View>
        )}
      </ScrollView>
      {process.env.EXPO_OS !== "android" && <ShowBooks />}
    </View>
  );
}

/**
 * Takes the field that is being typed in to the top, which leaves its hits the
 * room above the keyboard.
 */
function showHits(list: ScrollViewInstance | null) {
  const contents = list?.getInnerViewRef();
  if (!contents) return;
  TextInput.State.currentlyFocusedInput()?.measureLayout(contents, (_x, y) =>
    list?.scrollTo({ y: y - topSpace }),
  );
}

/**
 * The foot of the sheet, which says how many books the filters leave. Android
 * lays the sheet out at its full height, so there it is the stack's
 * `unstable_sheetFooter`, which stays at the edge that is seen and above the
 * keyboard. It does not make way for the keyboard: react-native-screens throws
 * when the footer's height changes while the sheet moves.
 */
export function ShowBooks() {
  const label = useShowLabel();
  const query = useLibraryQuery();
  const [atFirst] = useState(query);
  useAnnounce(query !== atFirst && label);
  return <Foot />;
}

function useShowLabel() {
  const { t } = useTranslation("library");
  const count = useShownBooks().length;
  return count > 0 ? t("chips.show", { count }) : t("chips.noneFit");
}

function Foot() {
  const styles = useThemed(themedStyles);
  const label = useShowLabel();
  const { bottom } = useSafeAreaInsets();
  const sides = useSheetSides(sheetMargin);
  return (
    <View style={[styles.foot, sides, { paddingBottom: bottom + 12 }]}>
      <PrimaryButton label={label} onPress={() => router.back()} />
    </View>
  );
}

function GroupTitle({ children }: { children: string }) {
  const styles = useThemed(themedStyles);
  return (
    <Text style={styles.groupTitle} accessibilityRole="header">
      {children}
    </Text>
  );
}

/** A filter with few values: each a pill that sets it or takes it back. */
function Choices({ filter }: { filter: Filter }) {
  const styles = useThemed(themedStyles);
  if (!filter.visible) return null;
  return (
    <View style={styles.choices}>
      <GroupTitle>{filter.label}</GroupTitle>
      <View style={styles.pills}>
        {filter.options.map(({ value, label }) => (
          <ChoicePill
            key={value}
            label={label}
            selected={filter.value === value}
            onPress={() => toggleFilter(filter.key, value)}
          />
        ))}
      </View>
    </View>
  );
}

/** The filters whose values are a list, with what it says about them. */
const lists = {
  narrator: {
    any: "library:narrator.any",
    find: "library:sheet.findNarrator",
    noneFound: "library:narrator.noneFound",
  },
  series: {
    any: "series:any",
    find: "library:sheet.findSeries",
    noneFound: "series:noneFound",
  },
  locationId: {
    any: "library:location.any",
    find: "locations:find",
    noneFound: "locations:noneFound",
  },
} as const;
type ListTexts = (typeof lists)[keyof typeof lists];

/** A list that may be long, folded to the value chosen from it. */
function FoldedList({ filter, texts }: { filter: Filter; texts: ListTexts }) {
  const styles = useThemed(themedStyles);
  const { t } = useTranslation(["library", "series", "locations"]);
  const [open, setOpen] = useState(false);
  if (!filter.visible) return null;
  const chosen = filter.chosen ?? t(texts.any);
  return (
    <View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={filter.label}
        accessibilityValue={{ text: chosen }}
        accessibilityState={{ expanded: open }}
        onPress={() => setOpen(!open)}
        style={({ pressed }) => [styles.fold, pressed && styles.pressed]}
      >
        <Text style={styles.foldLabel}>{filter.label}</Text>
        <Text style={styles.foldValue}>{chosen}</Text>
        <Chevron direction={open ? "down" : "right"} />
      </Pressable>
      {open && <FilterList filter={filter} texts={texts} />}
    </View>
  );
}

/** A filter's values with their counts; places are a tree. */
function FilterList({
  filter,
  texts,
  isTree = false,
}: {
  filter: Filter;
  texts: ListTexts;
  isTree?: boolean;
}) {
  const { t } = useTranslation(["library", "locations", "series"]);
  const format = useFormat();
  const [search, setSearch] = useState("");
  const searching = search.trim() !== "";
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
      {filter.options.length >= searchFrom && (
        <SearchField label={t(texts.find)} onChangeText={setSearch} />
      )}
      <View accessibilityRole="radiogroup" accessibilityLabel={filter.label}>
        {!searching && (
          <ListRow
            label={t(texts.any)}
            detail={format.number(filter.anyCount)}
            selected={filter.value === undefined}
            aside={isTree && <NoFold />}
            onPress={() => filter.choose(undefined)}
          />
        )}
        {isTree && (
          <PlaceTree
            places={places}
            value={filter.value}
            search={search}
            onChoose={filter.choose}
          />
        )}
        {listed.map((option) => (
          <ListRow
            key={option.value}
            label={option.label}
            detail={format.number(option.count)}
            selected={filter.value === option.value}
            line={isTree ? "above" : "below"}
            aside={isTree && <NoFold />}
            onPress={() => filter.choose(option.value)}
          />
        ))}
        {!isTree && searching && listed.length === 0 && (
          <NoneFound>{t(texts.noneFound)}</NoneFound>
        )}
      </View>
    </>
  );
}

/** What the sheet's top edge with its grabber needs. */
const topSpace = 24;

const themedStyles = themed((colors) =>
  StyleSheet.create({
    sheet: { flex: 1 },
    content: {
      ...readableColumn,
      paddingTop: topSpace,
      paddingBottom: 16,
      paddingHorizontal: sheetMargin,
      gap: 20,
    },
    header: {
      minHeight: 44,
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: 12,
    },
    title: {
      ...titleFont,
      flexShrink: 1,
      fontSize: 24,
      lineHeight: 30,
      color: colors.ink,
    },
    groupTitle: {
      fontSize: 14,
      lineHeight: 20,
      fontWeight: "600",
      color: colors.ink,
    },
    choices: { gap: 8 },
    pills: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
    fold: {
      minHeight: 48,
      flexDirection: "row",
      alignItems: "center",
      gap: 12,
    },
    foldLabel: { fontSize: 14, fontWeight: "600", color: colors.ink },
    foldValue: {
      flex: 1,
      textAlign: "right",
      fontSize: 15,
      color: colors.inkMuted,
    },
    pressed: { opacity: 0.7 },
    foot: {
      ...readableColumn,
      paddingTop: 8,
      backgroundColor: colors.surface,
    },
    footRoom: { marginHorizontal: -sheetMargin, opacity: 0 },
  }),
);
