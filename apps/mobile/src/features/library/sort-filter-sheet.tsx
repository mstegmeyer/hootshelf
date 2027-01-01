import { findOptions, searchFrom } from "@hootshelf/core";
import {
  type NativeStackNavigationProp,
  router,
  useNavigation,
} from "expo-router";
import type { ParamListBase } from "expo-router/react-navigation";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  type HostInstance,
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
import { editGenres } from "../you/open-you.ts";
import { shownShare } from "./filter-heights.ts";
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
  const { t } = useTranslation(["library", "genres"]);
  const query = useLibraryQuery();
  const filters = useFilters();
  const sides = useSheetSides(sheetMargin);
  const sort = currentSort(query);
  const sheet = useRef<HostInstance>(null);
  const covered = useCoveredHeight(sheet);
  const maxHeight = `${100 * useShownShare()}%` as const;
  const list = useRef<ScrollViewInstance>(null);
  const [footHeight, setFootHeight] = useState(0);
  // Once more when the list ends above Android's keyboard: until then it may
  // be too short below the field to go that far. A frame later, because Android
  // itself then takes the field to the list's end, with its hits out of sight.
  useEffect(() => {
    if (covered === 0) return;
    const frame = requestAnimationFrame(() => showHits(list.current));
    return () => cancelAnimationFrame(frame);
  }, [covered]);

  return (
    <View
      ref={sheet}
      collapsable={false}
      style={[styles.sheet, { maxHeight, marginBottom: covered }]}
    >
      <ScrollView
        ref={list}
        contentContainerStyle={[
          styles.content,
          sides,
          // iOS stretches a sheet's list to all of the sheet, below the foot too.
          process.env.EXPO_OS === "ios" && { paddingBottom: 16 + footHeight },
        ]}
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
        <Choices filter={filters.genre}>
          <TextButton label={t("genres:edit")} onPress={editGenres} />
        </Choices>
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
      </ScrollView>
      <ShowBooks hidden={covered > 0} onHeight={setFootHeight} />
    </View>
  );
}

/**
 * The share of the sheet that is seen. Android lays a sheet out for its full
 * height and lets it stand lower by moving it down, its end out of sight.
 */
function useShownShare() {
  const navigation = useNavigation<NativeStackNavigationProp<ParamListBase>>();
  const [share, setShare] = useState(() =>
    process.env.EXPO_OS === "android"
      ? shownShare({ index: 0, stable: true })
      : 1,
  );
  useEffect(() => {
    if (process.env.EXPO_OS !== "android") return;
    return navigation.addListener("sheetDetentChange", ({ data }) =>
      setShare(shownShare(data)),
    );
  }, [navigation]);
  return share;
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
 * The foot of the sheet, which says how many books the filters leave. Its
 * number is announced also while it is `hidden` to leave the keyboard the room.
 */
function ShowBooks({
  hidden,
  onHeight,
}: {
  hidden: boolean;
  onHeight: (height: number) => void;
}) {
  const styles = useThemed(themedStyles);
  const { t } = useTranslation("library");
  const { bottom } = useSafeAreaInsets();
  const sides = useSheetSides(sheetMargin);
  const count = useShownBooks().length;
  const label = count > 0 ? t("chips.show", { count }) : t("chips.noneFit");
  const query = useLibraryQuery();
  const [atFirst] = useState(query);
  useAnnounce(query !== atFirst && label);
  if (hidden) return null;
  return (
    <View
      onLayout={({ nativeEvent }) => onHeight(nativeEvent.layout.height)}
      style={[styles.foot, sides, { paddingBottom: bottom + 12 }]}
    >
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
function Choices({
  filter,
  children,
}: {
  filter: Filter;
  /** After the pills, in their row, which is then there without them too. */
  children?: ReactNode;
}) {
  const styles = useThemed(themedStyles);
  if (!filter.visible && !children) return null;
  return (
    <View style={styles.choices}>
      <GroupTitle>{filter.label}</GroupTitle>
      <View style={styles.pills}>
        {filter.visible &&
          filter.options.map(({ value, label }) => (
            <ChoicePill
              key={value}
              label={label}
              selected={filter.value === value}
              onPress={() => toggleFilter(filter.key, value)}
            />
          ))}
        {children}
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
  }),
);
