import {
  router,
  Stack,
  useFocusEffect,
  useIsFocused,
  useLocalSearchParams,
  useNavigation,
} from "expo-router";
import { useHeaderHeight } from "expo-router/react-navigation";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  type LayoutChangeEvent,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  type ViewInstance,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { type BookDetail, getBook } from "../../data/library.ts";
import { noteLookedAt } from "../../data/looked-at.ts";
import { localDb } from "../../local-db.ts";
import { corners, lightColors } from "../../theme.ts";
import { themed, useColors, useThemed } from "../../use-colors.ts";
import { useLocalData } from "../../use-local-data.ts";
import { BookLoans } from "../loans/book-loans.tsx";
import { BookMarks } from "../marks/book-marks.tsx";
import { usePageEnd } from "../player/mini-player.tsx";
import { useBookStatus, YourReading } from "../reading/book-reading.tsx";
import { takeGone } from "../reading/take-back.ts";
import { NeedsServerHint } from "../server/needs-server.tsx";
import { useSession } from "../session/session.ts";
import { useAboveKeyboard } from "../shell/above-keyboard.ts";
import { showActionMenu } from "../shell/action-menu";
import {
  pageMargin,
  readableColumn,
  twoColumnMinWidth,
} from "../shell/layout.ts";
import { MoreButton } from "../shell/more-button.tsx";
import { useCloseWhileOpen } from "../shell/only-while-open.ts";
import { usePaneRoom } from "../shell/pane-room.ts";
import { usePaneWidth } from "../shell/pane-width.tsx";
import { roomOf } from "../shell/room.ts";
import { usePageSides } from "../shell/side-space.tsx";
import { useLightStatusBar } from "../shell/status-bar.ts";
import { Toolbar } from "../shell/toolbar";
import { useServerReachable } from "../sync/refresh.ts";
import { BookHead } from "./book-head.tsx";
import { setPageScrolled } from "./cover-sight.ts";
import { Description } from "./description.tsx";
import { Details } from "./details.tsx";
import { useEbookUpload } from "./ebook-section.tsx";
import { useIsLeaving } from "./hold-removal.ts";
import { InThisHouse } from "./in-this-house.tsx";
import { NextInSeries } from "./next-in-series.tsx";
import { RemovedBook, useRemoveBook } from "./remove-book.tsx";
import { WhatOthersThink } from "./what-others-think.tsx";

/**
 * A book of the Library, read from the phone's copy: its head in the cover's
 * colour, then your reading, its copies and files, and what others say. Reading status and
 * progress, lending, returning and removing the book from the library work
 * offline; changing details, covers, copies, e-book files, the start date and clearing
 * the status need the server.
 */
export function BookScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const navigation = useNavigation();
  return (
    <BookPage
      key={id}
      id={id}
      onLeave={() => {
        // Otherwise it would close the page that was opened over this one.
        if (navigation.isFocused()) router.back();
      }}
    />
  );
}

/**
 * The book's page as a route, clear under the navigation bar, or `inPane`
 * beside a list. `onLeave` closes it, as the book is gone.
 */
export function BookPage({
  id,
  inPane = false,
  isCard = false,
  onLeave: close,
}: {
  id: string;
  inPane?: boolean;
  /** In a pane that starts below what the system draws at the top. */
  isCard?: boolean;
  onLeave: () => void;
}) {
  const styles = useThemed(themedStyles);
  const { t } = useTranslation("books");
  const colors = useColors();
  // The server answers a deletion long after it was pressed.
  const onLeave = useCloseWhileOpen(close);
  // The moment of a finished book, over this page, may have removed the book.
  useFocusEffect(() => {
    if (takeGone(id)) close();
  });
  const userId = useSession().user?.id ?? "";
  const book = useLocalData((db) => getBook(db, id, userId));
  useEffect(() => noteLookedAt(localDb, id), [id]);

  if (!book) {
    return (
      <View style={styles.notFound}>
        {/* The book's page left its bar clear, with white signs. */}
        {!inPane && (
          <Stack.Screen
            options={{
              title: "",
              headerTransparent: false,
              headerTintColor: colors.accent,
              headerStyle: { backgroundColor: colors.surface },
            }}
          />
        )}
        <Text style={styles.muted}>{t("page.notFound")}</Text>
        <Pressable
          accessibilityRole="button"
          onPress={onLeave}
          style={styles.link}
        >
          <Text style={styles.linkText}>{t("page.backToLibrary")}</Text>
        </Pressable>
      </View>
    );
  }
  // Keyed, so that another book in the pane starts at its top.
  return (
    <Page
      key={book.id}
      book={book}
      inPane={inPane}
      isCard={isCard}
      onLeave={onLeave}
    />
  );
}

/** The height of Android's navigation bar, which lies over the head there. */
const androidBar = 56;
/** How far the sheet's round corners lie over the head's lower edge. */
const sheetOverlap = 24;

function Page({
  book,
  inPane,
  isCard,
  onLeave,
}: {
  book: BookDetail;
  inPane: boolean;
  isCard: boolean;
  onLeave: () => void;
}) {
  const styles = useThemed(themedStyles);
  const colors = useColors();
  const twoColumns = usePaneWidth() >= twoColumnMinWidth;
  const reachable = useServerReachable();
  const { top } = useSafeAreaInsets();
  const isFocused = useIsFocused();
  const status = useBookStatus(book, onLeave);
  const upload = useEbookUpload(book.id, book.files);
  const room = roomOf(book.coverUrl ?? book.thumbnailUrl);
  const openMenu = useBookMenu(book, onLeave);
  const { t } = useTranslation("books");
  const [headHeight, setHeadHeight] = useState(0);
  const [isPast, setPast] = useState(false);
  const aboveKeyboard = useAboveKeyboard();
  const { inset, scroll } = usePageEnd((event) => {
    aboveKeyboard.onScroll?.(event);
    // The title, which the bar over the page then shows, stands about two
    // thirds down the head. Beside a list it is only the clock that counts.
    const end = inPane ? headHeight - sheetOverlap : headHeight * 0.55;
    setPast(event.nativeEvent.contentOffset.y > end);
  });
  useEffect(() => {
    setPageScrolled(book.id, isPast);
    return () => setPageScrolled(book.id, false);
  }, [book.id, isPast]);
  const sheetTop = useRef(0);
  const house = useRef<ViewInstance>(null);
  const others = useRef<ViewInstance>(null);
  const offsets = useRef({ house: 0, others: 0 });
  const headerHeight = useHeaderHeight();
  // The bar lies over the page; beside the list there is none.
  const bar = inPane ? 0 : headerHeight;
  const scrollTo = (part: "house" | "others") =>
    aboveKeyboard.ref.current?.scrollTo({
      y: sheetTop.current + offsets.current[part] - bar,
      animated: true,
    });
  const sides = usePageSides();
  const isOverHead = !isPast;
  useLightStatusBar(isFocused && !inPane && isOverHead);
  usePaneRoom(isOverHead ? room : null);
  // iOS keeps the scrolled page clear of the navigation bar itself, and on a
  // small iPhone the main button has to end above the tab bar.
  const headTop = inPane
    ? 16
    : process.env.EXPO_OS === "ios"
      ? 4
      : top + androidBar;

  const parts = (
    <>
      <View
        ref={house}
        style={styles.part}
        onLayout={({ nativeEvent }) => {
          offsets.current.house = nativeEvent.layout.y;
        }}
      >
        <InThisHouse
          book={book}
          upload={upload}
          borrowedFrom={status.data?.borrowedFrom ?? null}
          showRead={status.shown?.status === "read"}
          onLeave={onLeave}
        />
        <BookLoans bookId={book.id} />
      </View>
    </>
  );
  const about = (
    <>
      <BookMarks book={book} />
      <WhatOthersThink
        book={book}
        ref={others}
        onLayout={({ nativeEvent }) => {
          offsets.current.others = nativeEvent.layout.y;
        }}
      />
      <NextInSeries book={book} />
      <Details book={book} />
      <RemovedBook book={book} />
    </>
  );
  const own = (
    <>
      {!reachable && <NeedsServerHint />}
      {book.description && <Description text={book.description} />}
      <YourReading book={book} status={status} />
    </>
  );

  return (
    <>
      {!inPane && (
        <>
          <Stack.Screen
            options={{
              title: isPast ? book.title : "",
              headerLargeTitle: false,
              headerTransparent: true,
              headerTintColor: isOverHead ? lightColors.white : colors.accent,
              // iOS draws the way back on glass in its own colour, whatever
              // the tint: white only on dark glass.
              headerUserInterfaceStyle: isOverHead ? "dark" : undefined,
              headerStyle: {
                backgroundColor: isPast ? colors.surface : "transparent",
              },
              headerShadowVisible: isPast,
            }}
          />
          <Toolbar placement="right">
            <Toolbar.Button
              icon="ellipsis"
              accessibilityLabel={t("contents.more", { name: book.title })}
              tintColor={isOverHead ? lightColors.white : colors.accent}
              onPress={openMenu}
            />
          </Toolbar>
        </>
      )}
      <ScrollView
        {...aboveKeyboard}
        {...scroll}
        style={{ marginLeft: -sides.left, marginRight: -sides.right }}
        // Or the list's title, whose bar is as wide as both panes, would push
        // the book down, and up again as the list is scrolled.
        contentInsetAdjustmentBehavior={isCard ? "never" : "automatic"}
        contentContainerStyle={{ paddingBottom: 32 + inset }}
      >
        <View
          style={{
            backgroundColor: room,
            paddingTop: headTop,
            paddingLeft: sides.left,
            paddingRight: sides.right,
          }}
          onLayout={({ nativeEvent }: LayoutChangeEvent) =>
            setHeadHeight(nativeEvent.layout.height)
          }
        >
          {/* What shows when the page is pulled down past its start. */}
          <View style={[styles.above, { backgroundColor: room }]} />
          {inPane && (
            <View style={styles.paneButtons}>
              <MoreButton
                color={lightColors.white}
                label={t("contents.more", { name: book.title })}
                onPress={openMenu}
              />
            </View>
          )}
          <BookHead
            book={book}
            status={status}
            room={room}
            onShowCopies={() => scrollTo("house")}
            onShowHousehold={() => scrollTo("others")}
          />
        </View>
        <View
          style={[
            styles.sheet,
            {
              paddingLeft: sides.left + pageMargin,
              paddingRight: sides.right + pageMargin,
            },
          ]}
          onLayout={({ nativeEvent }) => {
            sheetTop.current = nativeEvent.layout.y;
          }}
        >
          {twoColumns ? (
            <View style={styles.columns}>
              <View style={styles.column}>
                {own}
                {about}
              </View>
              <View style={styles.column}>{parts}</View>
            </View>
          ) : (
            <View style={styles.singleColumn}>
              {own}
              {parts}
              {about}
            </View>
          )}
        </View>
      </ScrollView>
    </>
  );
}

/** What "…" offers: the cover and removal. */
function useBookMenu(book: BookDetail, onLeave: () => void) {
  const { t } = useTranslation(["books", "common", "sync"]);
  const reachable = useServerReachable();
  const isLeaving = useIsLeaving(book);
  const remove = useRemoveBook(book, onLeave);
  const disabled = !reachable || isLeaving;

  return () =>
    showActionMenu({
      title: book.title,
      message: reachable ? undefined : t("sync:needsServer"),
      cancel: t("common:form.cancel"),
      actions: [
        {
          label: t("covers.title"),
          disabled,
          onPress: () =>
            router.navigate({
              pathname: "/choose-cover",
              params: { bookId: book.id },
            }),
        },
        {
          label: remove.label,
          destructive: true,
          disabled: remove.disabled || isLeaving,
          onPress: remove.press,
        },
      ],
    });
}

const themedStyles = themed((colors) =>
  StyleSheet.create({
    above: {
      position: "absolute",
      left: 0,
      right: 0,
      bottom: "100%",
      height: 1000,
    },
    paneButtons: {
      flexDirection: "row",
      justifyContent: "flex-end",
      paddingHorizontal: pageMargin,
    },
    sheet: {
      marginTop: -sheetOverlap,
      paddingTop: 24,
      borderTopLeftRadius: corners.sheet,
      borderTopRightRadius: corners.sheet,
      backgroundColor: colors.surface,
    },
    singleColumn: { ...readableColumn, gap: 30 },
    columns: { flexDirection: "row", alignItems: "flex-start", gap: 32 },
    column: { flex: 1, gap: 30 },
    part: { gap: 30 },
    notFound: {
      flex: 1,
      alignItems: "center",
      justifyContent: "center",
      padding: 24,
    },
    muted: {
      fontSize: 14,
      lineHeight: 20,
      color: colors.inkMuted,
      textAlign: "center",
    },
    link: { minHeight: 44, justifyContent: "center" },
    linkText: { fontSize: 14, fontWeight: "600", color: colors.accent },
  }),
);
