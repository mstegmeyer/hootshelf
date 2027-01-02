import { router } from "expo-router";
import { useTranslation } from "react-i18next";
import { ScrollView, StyleSheet } from "react-native";
import { pageMargin } from "../shell/layout.ts";
import { FilterChip } from "./filter-chip.tsx";
import {
  filterCount,
  filterKeys,
  isQuickChip,
  quickChips,
  toggleFilter,
  useLibraryQuery,
} from "./library-query.ts";
import { TextChip } from "./text-chip.tsx";
import { useFilters } from "./use-filters.ts";

/**
 * What stands above the Library's covers: the way to all filters, those set in
 * there, and the ones most used, each a chip.
 */
export function LibraryHead() {
  const { t } = useTranslation("library");
  const count = filterCount(useLibraryQuery());
  const filters = useFilters();
  const chosen = filterKeys
    .map((key) => filters[key])
    .filter(({ key, value }) => value && !isQuickChip(key, value));
  const quick = quickChips.flatMap(({ key, value }) => {
    const { value: set, anyCount, options } = filters[key];
    const option = options.find((o) => o.value === value);
    const narrows = option && option.count > 0 && option.count < anyCount;
    return option && (narrows || set === value)
      ? [{ key, value, label: option.label, chosen: set === value }]
      : [];
  });

  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={styles.chips}
    >
      <TextChip />
      <FilterChip
        icon="slider.horizontal.3"
        label={t("chips.filter")}
        count={count}
        accessibilityValue={
          count > 0 ? t("chips.filtersSet", { count }) : undefined
        }
        onPress={() => router.push("/sort-and-filter")}
      />
      {chosen.map((filter) => (
        <FilterChip
          key={filter.key}
          label={filter.chosen ?? filter.label}
          accessibilityLabel={t("clearFilter", {
            filter: filter.label,
            value: filter.chosen ?? "",
          })}
          chosen
          clears
          onPress={() => filter.choose(undefined)}
        />
      ))}
      {quick.map(({ key, value, label, chosen }) => (
        <FilterChip
          key={value}
          label={label}
          chosen={chosen}
          onPress={() => toggleFilter(key, value)}
        />
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  chips: { paddingHorizontal: pageMargin, gap: 8 },
});
