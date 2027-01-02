import { normalizeIsbn } from "@hootshelf/core";
import { FlashList } from "@shopify/flash-list";
import { router, Stack, useFocusEffect } from "expo-router";
import type { TFunction } from "i18next";
import { useCallback, useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import {
  BackHandler,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from "react-native";
import type { SearchBarCommands } from "react-native-screens";
import {
  type LibrarySummary,
  librarySummary,
  listLibrary,
  suggestBooks,
} from "../../data/library.ts";
import { themed, useColors, useThemed } from "../../use-colors.ts";
import { useLocalData } from "../../use-local-data.ts";
import { heldBook } from "../books/removal.ts";
import { useMiniPlayerInset } from "../player/mini-player.tsx";
import { NeedsServerHint } from "../server/needs-server.tsx";
import { useSession } from "../session/session.ts";
import { openBook } from "../shell/chosen-book.ts";
import { coverColumns } from "../shell/layout.ts";
import { usePaneWidth } from "../shell/pane-width.tsx";
import { Toolbar } from "../shell/toolbar";
import { TwoPane } from "../shell/two-pane.tsx";
import { useHeld } from "../sync/held.ts";
import { NotLoaded } from "../sync/not-loaded.tsx";
import {
  useLoadState,
  usePullToRefresh,
  useServerReachable,
} from "../sync/refresh.ts";
import { LibraryLines } from "../transcripts/library-lines.tsx";
import { FilterChip } from "./filter-chip.tsx";
import { GridBook } from "./grid-book.tsx";
import {
  changeLibraryQuery,
  clearFilters,
  type FilterKey,
  filterCount,
  hasSearchOrFilters,
  useLibraryQuery,
} from "./library-query.ts";
import { useFilters } from "./use-filters.ts";

// The grid's outer margin and the space between its columns, as on the web.
const margin = 16;
const gap = 12;

export function LibraryScreen() {
  const { t } = useTranslation("common");
  const state = useLoadState();
  return (
    <TwoPane tab="library">
      {state === "loaded" ? (
        <LibraryGrid />
      ) : (
        <NotLoaded state={state} title={t("nav.library")} />
      )}
    </TwoPane>
  );
}

function LibraryGrid() {
  const styles = useThemed(themedStyles);
  const colors = useColors();
  const { t } = useTranslation(["library", "common", "books"]);
  const user = useSession().user;
  const query = useLibraryQuery();
  const { items: listed, total } = useLocalData((db) =>
    listLibrary(db, user?.id ?? "", query),
  );
  const { has } = useHeld();
  const items = listed.filter(({ id }) => !has(heldBook(id)));
  const summary = useLocalData(librarySummary);
  const width = usePaneWidth();
  const { fontScale } = useWindowDimensions();
  const columns = coverColumns(width, margin, gap, fontScale);
  const coverWidth = (width - 2 * margin + gap) / columns - gap;
  const searchBar = useRef<SearchBarCommands>(null);
  const { refreshing, onRefresh } = usePullToRefresh();
  const miniInset = useMiniPlayerInset();
  const reachable = useServerReachable();
  const trimmedQuery = query.q?.trim() ?? "";

  // A book's series line ends the search from outside this screen. Typing
  // the field empty leaves "", which must not reach back into the field.
  useEffect(() => {
    if (query.q === undefined) searchBar.current?.clearText();
  }, [query.q]);

  // Android's Back does not close the search field, which would leave the
  // query applied with no field to show it: Back ends the search first.
  const searching = query.q !== undefined;
  useFocusEffect(
    useCallback(() => {
      if (process.env.EXPO_OS !== "android" || !searching) return;
      const subscription = BackHandler.addEventListener(
        "hardwareBackPress",
        () => {
          searchBar.current?.cancelSearch();
          changeLibraryQuery({ q: undefined });
          return true;
        },
      );
      return () => subscription.remove();
    }, [searching]),
  );

  const clearSearchAndFilters = () => {
    searchBar.current?.clearText();
    changeLibraryQuery({
      q: undefined,
      locationId: undefined,
      format: undefined,
      reading: undefined,
      genre: undefined,
      series: undefined,
      narrator: undefined,
      sort: undefined,
    });
  };

  return (
    <>
      <Stack.Screen options={{ title: t("common:nav.library") }} />
      <Stack.SearchBar
        ref={searchBar}
        placeholder={t("searchPlaceholder")}
        autoCapitalize="none"
        // Android paints the field in its own colours: white typed text that
        // vanishes on the light field, and a dim hint and icons. iOS already
        // reads its own text colour in both appearances, so it keeps that.
        textColor={process.env.EXPO_OS === "android" ? colors.ink : undefined}
        hintTextColor={colors.inkMuted}
        headerIconColor={colors.inkMuted}
        // Android: no prop colours the magnifier drawn into the hint, which
        // stays near-white on the light field.
        shouldShowHintSearchIcon={false}
        // iOS: keep the field shown under the large title instead of
        // hiding it until the list is pulled down. "stacked" stops iOS 26
        // from folding it into the toolbar, which would crowd the buttons.
        hideWhenScrolling={false}
        placement="stacked"
        onChangeText={(event) =>
          changeLibraryQuery({ q: event.nativeEvent.text })
        }
        onCancelButtonPress={() => changeLibraryQuery({ q: undefined })}
        // Android has no cancel button: closing the search field ends it.
        onClose={() => changeLibraryQuery({ q: undefined })}
      />
      <Toolbar placement="right">
        <Toolbar.Menu icon="plus" accessibilityLabel={t("common:nav.addBook")}>
          <Toolbar.MenuAction
            icon="barcode.viewfinder"
            onPress={() => router.push("/scan")}
          >
            {t("books:add.menu.scan")}
          </Toolbar.MenuAction>
          <Toolbar.MenuAction
            icon="magnifyingglass"
            disabled={!reachable}
            onPress={() => router.push("/add-book")}
          >
            {t("books:add.menu.search")}
          </Toolbar.MenuAction>
          <Toolbar.MenuAction
            icon="square.and.pencil"
            disabled={!reachable}
            onPress={() =>
              router.push({
                pathname: "/add-book",
                params: { tab: "manual" },
              })
            }
          >
            {t("books:add.menu.manual")}
          </Toolbar.MenuAction>
          <Toolbar.MenuAction
            icon="square.and.arrow.up"
            disabled={!reachable}
            onPress={() =>
              router.push({
                pathname: "/add-book",
                params: { tab: "upload" },
              })
            }
          >
            {t("books:add.menu.upload")}
          </Toolbar.MenuAction>
        </Toolbar.Menu>
      </Toolbar>
      <FlashList
        data={items}
        key={columns}
        numColumns={columns}
        keyExtractor={(item) => item.id}
        renderItem={({ item }) => (
          <View style={styles.cell}>
            <GridBook item={item} width={coverWidth} />
          </View>
        )}
        ListHeaderComponent={
          <View style={styles.header}>
            <Text style={styles.summary}>
              {summaryText(
                t,
                summary,
                hasSearchOrFilters(query) ? total : undefined,
              )}
              {summary.lentOut > 0 && (
                <>
                  {" · "}
                  <Text
                    accessibilityRole="link"
                    onPress={() => router.navigate("/loans")}
                    style={styles.summaryLink}
                  >
                    {t("lentOut", { count: summary.lentOut })}
                  </Text>
                </>
              )}
            </Text>
            <Chips />
          </View>
        }
        ListEmptyComponent={
          <View style={styles.empty}>
            {hasSearchOrFilters(query) ? (
              <>
                <Text style={styles.emptyText}>{t("noMatches")}</Text>
                <Pressable
                  accessibilityRole="button"
                  onPress={clearSearchAndFilters}
                  style={({ pressed }) => [
                    styles.emptyAction,
                    pressed && styles.pressed,
                  ]}
                >
                  <Text style={styles.emptyActionText}>
                    {t("clearFilters")}
                  </Text>
                </Pressable>
                {trimmedQuery !== "" && (
                  <>
                    <Suggestions q={trimmedQuery} userId={user?.id ?? ""} />
                    <Pressable
                      accessibilityRole="button"
                      accessibilityState={{ disabled: !reachable }}
                      disabled={!reachable}
                      onPress={() => {
                        const isbn = normalizeIsbn(trimmedQuery);
                        router.push({
                          pathname: "/add-book",
                          params: isbn
                            ? { lookupIsbn: isbn }
                            : { title: trimmedQuery },
                        });
                      }}
                      style={({ pressed }) => [
                        styles.emptyAction,
                        pressed && styles.pressed,
                      ]}
                    >
                      <Text
                        style={[
                          styles.emptyActionText,
                          !reachable && styles.emptyActionDisabled,
                        ]}
                      >
                        {t("lookUpInCatalogues", { q: trimmedQuery })}
                      </Text>
                    </Pressable>
                    {!reachable && <NeedsServerHint />}
                  </>
                )}
              </>
            ) : (
              <Text style={styles.emptyText}>{t("empty")}</Text>
            )}
          </View>
        }
        ListFooterComponent={<LibraryLines />}
        contentInsetAdjustmentBehavior="automatic"
        // Otherwise a changed filter scrolls to wherever the first book
        // shown before is now.
        maintainVisibleContentPosition={{ disabled: true }}
        contentContainerStyle={{
          ...styles.grid,
          paddingBottom: 24 + miniInset,
        }}
        keyboardDismissMode="on-drag"
        refreshing={refreshing}
        onRefresh={onRefresh}
      />
    </>
  );
}

/** "Did you mean": books close to a search with a typo, if any. */
function Suggestions({ q, userId }: { q: string; userId: string }) {
  const styles = useThemed(themedStyles);
  const { t } = useTranslation("library");
  const { has } = useHeld();
  const items = useLocalData((db) => suggestBooks(db, userId, q)).items.filter(
    ({ id }) => !has(heldBook(id)),
  );
  if (items.length === 0) return null;
  return (
    <View style={styles.suggestions}>
      <Text style={styles.emptyText}>{t("didYouMean")}</Text>
      {items.map((item) => (
        <Pressable
          key={item.id}
          accessibilityRole="button"
          onPress={() => openBook("/", item.id)}
          style={({ pressed }) => [
            styles.emptyAction,
            pressed && styles.pressed,
          ]}
        >
          <Text style={styles.emptyActionText}>{item.title}</Text>
        </Pressable>
      ))}
    </View>
  );
}

/**
 * The sort, then a chip for each filter that would narrow the list: unset it
 * opens the list, set it clears. From two filters on, one chip clears them all.
 */
function Chips() {
  const styles = useThemed(themedStyles);
  const { t } = useTranslation("library");
  const query = useLibraryQuery();
  const filters = useFilters().filter((filter) => filter.visible);
  const open = (filter: FilterKey | "sort") =>
    router.push({ pathname: "/sort-and-filter", params: { filter } });
  const sortName = query.sort && t(`sort.${query.sort}`);

  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={styles.pills}
    >
      <FilterChip
        icon="arrow.up.arrow.down"
        label={sortName}
        accessibilityLabel={t("sheet.sortBy")}
        accessibilityValue={sortName}
        onPress={() => open("sort")}
      />
      {filters.map((filter) =>
        filter.value ? (
          <FilterChip
            key={filter.key}
            label={filter.chosen ?? filter.label}
            accessibilityLabel={t("clearFilter", {
              filter: filter.label,
              value: filter.chosen ?? "",
            })}
            chosen
            trailing="clear"
            onPress={() => filter.choose(undefined)}
          />
        ) : (
          <FilterChip
            key={filter.key}
            label={filter.label}
            trailing="list"
            onPress={() => open(filter.key)}
          />
        ),
      )}
      {filterCount(query) >= 2 && (
        <FilterChip label={t("clearAll")} onPress={clearFilters} />
      )}
    </ScrollView>
  );
}

// As the web's Library header puts it.
function summaryText(
  t: TFunction<"library">,
  summary: LibrarySummary,
  shown?: number,
) {
  if (shown !== undefined) return t("booksOf", { shown, count: summary.books });
  let text = t("books", { count: summary.books });
  if (summary.locations > 0)
    text += ` ${t("inPlaces", { count: summary.locations })}`;
  return text;
}

const themedStyles = themed((colors) =>
  StyleSheet.create({
    grid: { paddingHorizontal: margin - gap / 2, paddingBottom: 24 },
    cell: { paddingHorizontal: gap / 2, paddingBottom: 16 },
    header: { marginHorizontal: gap / 2 - margin, marginBottom: 4 },
    summary: {
      paddingHorizontal: margin,
      fontSize: 15,
      lineHeight: 22,
      color: colors.inkMuted,
    },
    pills: { paddingHorizontal: margin, gap: 6 },
    summaryLink: { textDecorationLine: "underline" },
    empty: {
      marginTop: 8,
      marginHorizontal: gap / 2,
      paddingHorizontal: 24,
      paddingVertical: 48,
      borderWidth: 1,
      borderStyle: "dashed",
      borderColor: colors.border,
      borderRadius: 12,
      backgroundColor: colors.surface,
      alignItems: "center",
    },
    emptyText: {
      fontSize: 14,
      lineHeight: 20,
      color: colors.inkMuted,
      textAlign: "center",
    },
    suggestions: { marginVertical: 8, alignItems: "center" },
    emptyAction: { minHeight: 44, justifyContent: "center" },
    emptyActionText: {
      fontSize: 14,
      fontWeight: "600",
      color: colors.accent,
      textAlign: "center",
    },
    emptyActionDisabled: { color: colors.control },
    pressed: { opacity: 0.7 },
  }),
);
