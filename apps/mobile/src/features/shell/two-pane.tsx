import {
  router,
  useIsFocused,
  useNavigation,
  usePathname,
  useRoute,
} from "expo-router";
import { type ReactNode, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { StyleSheet, Text, useWindowDimensions, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { themed, useColors, useThemed } from "../../use-colors.ts";
import { bookHref } from "../books/book-href.ts";
import { BookPage } from "../books/book-screen.tsx";
import {
  type BookTab,
  bookRoute,
  chooseBook,
  rootPath,
  setPaneShown,
  useChosenBook,
} from "./chosen-book.ts";
import {
  besideMargin,
  listPaneWidth,
  pageMargin,
  twoPaneMinWidth,
} from "./layout.ts";
import { PaneRoomProvider } from "./pane-room.ts";
import {
  BesideProvider,
  PaneWidthProvider,
  usePaneWidth,
} from "./pane-width.tsx";
import {
  PageSidesProvider,
  useHasSideBar,
  usePageSides,
} from "./side-space.tsx";
import { useLightStatusBar } from "./status-bar.ts";

/** The iPad's navigation bar, in which the tabs stand, below the status bar. */
const padBarHeight = 54;

/**
 * A list of books on a tab: where the window is wide enough, its list stays on
 * the left and the chosen book's page shows on the right.
 */
export function TwoPane({
  tab,
  children,
}: {
  tab: BookTab;
  children: ReactNode;
}) {
  const styles = useThemed(themedStyles);
  const colors = useColors();
  const width = usePaneWidth();
  const wide = width >= twoPaneMinWidth;
  const { left, top } = useSafeAreaInsets();
  const listWidth = listPaneWidth(
    useWindowDimensions().width,
    besideMargin(left, pageMargin),
  );
  const ownWidth = wide ? listWidth : width;
  const bookId = useChosenBook(tab);
  useKeepPlace(tab, wide, bookId);
  const sides = usePageSides();
  const [listRoom, setListRoom] = useState<string | null>(null);
  const [bookRoom, setBookRoom] = useState<string | null>(null);
  const hasSideBar = useHasSideBar();
  const isIos = process.env.EXPO_OS === "ios";
  // Android's navigation bar, which only Today hides, is above both panes.
  const reachesTop = isIos || tab === "today";
  const isCapped = wide && reachesTop && !hasSideBar;
  // The strip ends below the iPad's tabs, which Today's safe area has in it.
  const capHeight = tab === "today" ? top : top + padBarHeight;
  // A side bar holds the clock, and lies over the book alone.
  const underClock = hasSideBar ? bookRoom : (listRoom ?? bookRoom);
  useLightStatusBar(
    useIsFocused() && wide && reachesTop && underClock !== null,
  );

  return (
    <BesideProvider value={wide}>
      <View style={styles.row}>
        {/* The list stays mounted when the window crosses the width, which
          keeps its scroll position and search. Its width is always set: on a
          folded iPhone Duo it kept the one of before when it was to fill the
          space instead. */}
        <PaneRoomProvider value={setListRoom}>
          <PageSidesProvider value={wide ? { ...sides, right: 0 } : sides}>
            <PaneWidthProvider value={ownWidth}>
              <View style={{ width: ownWidth }}>
                {children}
                {isCapped && !listRoom && bookRoom && (
                  <Cap room={bookRoom} height={capHeight} />
                )}
              </View>
            </PaneWidthProvider>
          </PageSidesProvider>
        </PaneRoomProvider>
        {wide && (
          <>
            <View style={styles.divider}>
              {isCapped && underClock && (
                <Cap room={underClock} height={capHeight} />
              )}
            </View>
            <PaneRoomProvider value={setBookRoom}>
              <PageSidesProvider value={{ ...sides, left: 0 }}>
                <PaneWidthProvider value={width - listWidth - 1}>
                  <View style={styles.fill}>
                    {bookId ? (
                      <BookPage
                        key={bookId}
                        id={bookId}
                        inPane
                        paneTop={!isIos && reachesTop ? top : 0}
                        onLeave={() => chooseBook(tab, null)}
                      />
                    ) : (
                      <Placeholder />
                    )}
                    {/* Or a scrolled book would run under the clock. */}
                    {isCapped && !bookRoom && (listRoom || bookId) && (
                      <Cap
                        room={listRoom ?? colors.surface}
                        height={capHeight}
                      />
                    )}
                  </View>
                </PaneWidthProvider>
              </PageSidesProvider>
            </PaneRoomProvider>
          </>
        )}
      </View>
    </BesideProvider>
  );
}

/** The strip under the clock and the tabs in the colour that the pane beside it has there. */
function Cap({ room, height }: { room: string; height: number }) {
  const styles = useThemed(themedStyles);
  return (
    <View
      pointerEvents="none"
      style={[styles.cap, { height, backgroundColor: room }]}
    />
  );
}

function Placeholder() {
  const styles = useThemed(themedStyles);
  const { t } = useTranslation("books");
  return (
    <View style={styles.placeholder}>
      <Text style={styles.placeholderText}>{t("page.choose")}</Text>
    </View>
  );
}

/**
 * Carries the open book over when the window changes between the two
 * layouts: a chosen book becomes a pushed page and back. Each side acts
 * only on the state that the other leaves behind, so they cannot loop.
 */
function useKeepPlace(tab: BookTab, wide: boolean, chosenId: string | null) {
  const pathname = usePathname();
  const navigation = useNavigation();
  const route = useRoute();
  useEffect(() => setPaneShown(wide), [wide]);

  useEffect(() => {
    if (!wide && chosenId && pathname === rootPath[tab]) {
      chooseBook(tab, null);
      router.push(bookHref(rootPath[tab], chosenId));
    }
  }, [wide, chosenId, pathname, tab]);

  useEffect(() => {
    const id = bookRoute(tab).exec(pathname)?.[1];
    // Only a page directly above the list: further ones stay a stack.
    if (wide && id && navigation.getState()?.routes.at(-2)?.key === route.key) {
      chooseBook(tab, id);
      router.back();
    }
  }, [wide, pathname, tab, navigation, route]);
}

const themedStyles = themed((colors) =>
  StyleSheet.create({
    row: { flex: 1, flexDirection: "row" },
    fill: { flex: 1 },
    cap: { position: "absolute", top: 0, left: 0, right: 0 },
    divider: {
      width: StyleSheet.hairlineWidth,
      backgroundColor: colors.border,
    },
    placeholder: {
      flex: 1,
      alignItems: "center",
      justifyContent: "center",
      padding: 24,
    },
    placeholderText: {
      fontSize: 14,
      lineHeight: 20,
      color: colors.inkMuted,
      textAlign: "center",
    },
  }),
);
