import { normalizeIsbn } from "@hootshelf/core";
import { FlashList, type FlashListRef } from "@shopify/flash-list";
import { router, Stack, useFocusEffect, usePathname } from "expo-router";
import { useCallback, useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import {
  BackHandler,
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from "react-native";
import type { SearchBarCommands } from "react-native-screens";
import { type LibraryItem, suggestBooks } from "../../data/library.ts";
import { lateBookIds } from "../../data/loans.ts";
import { themed, useColors, useThemed } from "../../use-colors.ts";
import { useLocalData } from "../../use-local-data.ts";
import { useToday } from "../../use-today.ts";
import { heldBook } from "../books/removal.ts";
import { usePageEnd } from "../player/mini-player.tsx";
import { NeedsServerHint } from "../server/needs-server.tsx";
import { useSession } from "../session/session.ts";
import { useCard } from "../shell/card.ts";
import { openBook, rootPath } from "../shell/chosen-book.ts";
import {
  PrimaryButton,
  SecondaryButton,
  TextButton,
} from "../shell/form-controls.tsx";
import { coverColumns, pageMargin } from "../shell/layout.ts";
import { usePaneWidth } from "../shell/pane-width.tsx";
import { titleFont } from "../shell/title-font.ts";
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
import { BooksAboveSheet } from "./books-above-sheet.tsx";
import { GridBook } from "./grid-book.tsx";
import { LibraryHead } from "./library-head.tsx";
import {
  changeLibraryQuery,
  clearFilters,
  filterCount,
  useLibraryQuery,
} from "./library-query.ts";
import { useLibraryView } from "./library-view.ts";
import { LibraryViewSwitch } from "./library-view-switch.tsx";
import { Shelves } from "./shelves.tsx";
import { useShownBooks } from "./use-shown-books.ts";

/** The space between the covers' columns. */
const gap = 13;

export function LibraryScreen() {
  const { t } = useTranslation("common");
  const state = useLoadState();
  return (
    <TwoPane tab="library">
      {state === "loaded" ? (
        <Library />
      ) : (
        <NotLoaded state={state} title={t("nav.library")} />
      )}
    </TwoPane>
  );
}

/** The library as covers or as shelves, with the search that both share. */
function Library() {
  const styles = useThemed(themedStyles);
  const colors = useColors();
  const { t } = useTranslation(["library", "common", "books"]);
  const query = useLibraryQuery();
  const view = useLibraryView();
  const searchBar = useRef<SearchBarCommands>(null);
  const reachable = useServerReachable();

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

  const clearSearch = () => {
    searchBar.current?.clearText();
    changeLibraryQuery({ q: undefined });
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
      {view === "covers" ? (
        <Covers
          onClearAll={() => {
            clearSearch();
            changeLibraryQuery({ sort: undefined });
            clearFilters();
          }}
        />
      ) : (
        <Shelves
          nothingFound={
            <View style={styles.grid}>
              <NothingFound
                message={t("shelves.noMatches")}
                clearLabel={t("shelves.clearSearch")}
                onClear={clearSearch}
              />
            </View>
          }
          emptyLibrary={
            <View style={styles.grid}>
              <EmptyShelf />
            </View>
          }
        />
      )}
    </>
  );
}

function Covers({ onClearAll }: { onClearAll: () => void }) {
  const styles = useThemed(themedStyles);
  const { t } = useTranslation("library");
  const query = useLibraryQuery();
  const items = useShownBooks();
  const today = useToday();
  const late = useLocalData((db) => lateBookIds(db, today));
  const width = usePaneWidth();
  const { fontScale, height } = useWindowDimensions();
  const columns = coverColumns(width, pageMargin, gap, fontScale);
  const coverWidth = (width - 2 * pageMargin + gap) / columns - gap;
  const isFiltering = usePathname() === "/sort-and-filter";
  const list = useRef<FlashListRef<LibraryItem>>(null);
  const { refreshing, onRefresh } = usePullToRefresh();
  const { inset, scroll } = usePageEnd();
  const isNarrowed = Boolean(query.q?.trim()) || filterCount(query) > 0;

  return (
    <>
      {isFiltering && <BooksAboveSheet list={list} />}
      <FlashList
        {...scroll}
        ref={list}
        data={items}
        key={columns}
        numColumns={columns}
        keyExtractor={(item) => item.id}
        renderItem={({ item }) => (
          <View style={styles.cell}>
            <GridBook item={item} late={late} width={coverWidth} />
          </View>
        )}
        ListHeaderComponent={
          <View style={styles.head}>
            <LibraryViewSwitch />
            {(items.length > 0 || isNarrowed) && <LibraryHead />}
          </View>
        }
        ListEmptyComponent={
          isNarrowed ? <NothingFits onClear={onClearAll} /> : <EmptyShelf />
        }
        ListFooterComponent={
          <>
            {items.length > 0 && (
              <Text style={styles.count}>
                {t("books", { count: items.length })}
              </Text>
            )}
            <LibraryLines q={query.q ?? ""} />
          </>
        }
        contentInsetAdjustmentBehavior="automatic"
        // Otherwise a changed filter scrolls to wherever the first book
        // shown before is now.
        maintainVisibleContentPosition={{ disabled: true }}
        // For `BooksAboveSheet`: iOS would not scroll under its header, and a
        // few books are too short a list to be moved up.
        scrollToOverflowEnabled
        contentContainerStyle={{
          ...styles.grid,
          paddingBottom: isFiltering ? height : 24 + inset,
        }}
        keyboardDismissMode="on-drag"
        refreshing={refreshing}
        onRefresh={onRefresh}
      />
    </>
  );
}

/** What to do when the search and the filters leave no book. */
function NothingFits({ onClear }: { onClear: () => void }) {
  const styles = useThemed(themedStyles);
  const card = useCard();
  const { t } = useTranslation("library");
  if (!useLibraryQuery().q?.trim()) {
    return (
      <View style={[styles.empty, card]}>
        <Text style={styles.emptyText}>{t("chips.noneFitAll")}</Text>
        <TextButton label={t("clearAll")} onPress={clearFilters} />
      </View>
    );
  }
  return (
    <NothingFound
      message={t("noMatches")}
      clearLabel={t("clearFilters")}
      onClear={onClear}
    />
  );
}

/** What to do when a search finds no book. */
function NothingFound({
  message,
  clearLabel,
  onClear,
}: {
  message: string;
  clearLabel: string;
  onClear: () => void;
}) {
  const styles = useThemed(themedStyles);
  const card = useCard();
  const { t } = useTranslation("library");
  const userId = useSession().user?.id ?? "";
  const q = useLibraryQuery().q?.trim() ?? "";
  const reachable = useServerReachable();
  return (
    <View style={[styles.empty, card]}>
      <Text style={styles.emptyText}>{message}</Text>
      <Pressable
        accessibilityRole="button"
        onPress={onClear}
        style={({ pressed }) => [styles.emptyAction, pressed && styles.pressed]}
      >
        <Text style={styles.emptyActionText}>{clearLabel}</Text>
      </Pressable>
      <Suggestions q={q} userId={userId} />
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ disabled: !reachable }}
        disabled={!reachable}
        onPress={() => {
          const isbn = normalizeIsbn(q);
          router.push({
            pathname: "/add-book",
            params: isbn ? { lookupIsbn: isbn } : { title: q },
          });
        }}
        style={({ pressed }) => [styles.emptyAction, pressed && styles.pressed]}
      >
        <Text
          style={[
            styles.emptyActionText,
            !reachable && styles.emptyActionDisabled,
          ]}
        >
          {t("lookUpInCatalogues", { q })}
        </Text>
      </Pressable>
      {!reachable && <NeedsServerHint />}
    </View>
  );
}

/** A library without books, with the two ways to its first one. */
function EmptyShelf() {
  const styles = useThemed(themedStyles);
  const card = useCard();
  const { t } = useTranslation(["library", "books"]);
  const reachable = useServerReachable();
  return (
    <View style={[styles.empty, card]}>
      <Text style={styles.emptyTitle} accessibilityRole="header">
        {t("emptyShelf.title")}
      </Text>
      <View style={styles.firstBook}>
        <PrimaryButton
          label={t("emptyShelf.scan")}
          onPress={() => router.push("/scan")}
        />
        <SecondaryButton
          label={t("books:lookup.enterByHand")}
          disabled={!reachable}
          onPress={() =>
            router.push({ pathname: "/add-book", params: { tab: "manual" } })
          }
        />
      </View>
      {!reachable && <NeedsServerHint />}
    </View>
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
          onPress={() => openBook(rootPath.library, item.id)}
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

const themedStyles = themed((colors) =>
  StyleSheet.create({
    grid: { paddingHorizontal: pageMargin - gap / 2 },
    cell: { paddingHorizontal: gap / 2, paddingBottom: 20 },
    head: {
      marginHorizontal: gap / 2 - pageMargin,
      paddingTop: 8,
      paddingBottom: 16,
      gap: 12,
    },
    count: {
      paddingTop: 6,
      fontSize: 15,
      lineHeight: 22,
      color: colors.inkMuted,
      textAlign: "center",
    },
    empty: {
      marginTop: 8,
      marginHorizontal: gap / 2,
      paddingHorizontal: 24,
      paddingVertical: 48,
      alignItems: "center",
    },
    emptyText: {
      fontSize: 14,
      lineHeight: 20,
      color: colors.inkMuted,
      textAlign: "center",
    },
    emptyTitle: {
      ...titleFont,
      fontSize: 22,
      lineHeight: 28,
      color: colors.ink,
      textAlign: "center",
    },
    firstBook: {
      alignSelf: "stretch",
      marginTop: 16,
      marginBottom: 8,
      gap: 8,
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
