import { FlashList, type FlashListRef } from "@shopify/flash-list";
import { router, Stack, usePathname } from "expo-router";
import { useRef } from "react";
import { useTranslation } from "react-i18next";
import { StyleSheet, Text, useWindowDimensions, View } from "react-native";
import type { LibraryItem } from "../../data/library.ts";
import { lateBookIds } from "../../data/loans.ts";
import { themed, useThemed } from "../../use-colors.ts";
import { useLocalData } from "../../use-local-data.ts";
import { useToday } from "../../use-today.ts";
import { openFind } from "../find/open-find.ts";
import { usePageEnd } from "../player/mini-player.tsx";
import { useCard } from "../shell/card.ts";
import {
  PrimaryButton,
  SecondaryButton,
  TextButton,
} from "../shell/form-controls.tsx";
import { coverColumns, pageMargin } from "../shell/layout.ts";
import { usePaneWidth } from "../shell/pane-width.tsx";
import { titleFont } from "../shell/title-font.ts";
import { TwoPane } from "../shell/two-pane.tsx";
import { NotLoaded } from "../sync/not-loaded.tsx";
import { useLoadState, usePullToRefresh } from "../sync/refresh.ts";
import { BooksAboveSheet } from "./books-above-sheet.tsx";
import { GridBook } from "./grid-book.tsx";
import { LibraryHead } from "./library-head.tsx";
import {
  clearFilters,
  filterCount,
  setLibraryText,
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

/** The library as covers or as shelves. */
function Library() {
  const styles = useThemed(themedStyles);
  const { t } = useTranslation(["library", "common"]);
  const view = useLibraryView();
  return (
    <>
      <Stack.Screen options={{ title: t("common:nav.library") }} />
      {view === "covers" ? (
        <Covers />
      ) : (
        <Shelves
          nothingFound={
            <View style={styles.grid}>
              <NothingFound />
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

function Covers() {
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
        ListEmptyComponent={isNarrowed ? <NothingFits /> : <EmptyShelf />}
        ListFooterComponent={
          items.length > 0 ? (
            <Text style={styles.count}>
              {t("books", { count: items.length })}
            </Text>
          ) : null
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

/** What to do when the words and the filters leave no book. */
function NothingFits() {
  const styles = useThemed(themedStyles);
  const card = useCard();
  const { t } = useTranslation("library");
  return (
    <View style={[styles.empty, card]}>
      <Text style={styles.emptyText}>{t("chips.noneFitAll")}</Text>
      <TextButton
        label={t("clearAll")}
        onPress={() => {
          setLibraryText(null);
          clearFilters();
        }}
      />
    </View>
  );
}

/** Shelves on which the words from Find stand no book. */
function NothingFound() {
  const styles = useThemed(themedStyles);
  const card = useCard();
  const { t } = useTranslation("library");
  return (
    <View style={[styles.empty, card]}>
      <Text style={styles.emptyText}>{t("shelves.noMatches")}</Text>
      <TextButton
        label={t("shelves.clearSearch")}
        onPress={() => setLibraryText(null)}
      />
    </View>
  );
}

/** A library without books, with the two ways to its first one. */
function EmptyShelf() {
  const styles = useThemed(themedStyles);
  const card = useCard();
  const { t } = useTranslation(["library", "common"]);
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
          label={t("common:nav.addBook")}
          onPress={() => openFind()}
        />
      </View>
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
  }),
);
