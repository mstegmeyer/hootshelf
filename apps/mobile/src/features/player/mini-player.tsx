import { chapterAt } from "@hootshelf/core";
import { Image } from "expo-image";
import { router } from "expo-router";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Platform, Pressable, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { themed, useColors, useThemed } from "../../use-colors.ts";
import { coverPlace } from "../books/cover-place.ts";
import { type OnScroll, useMessageRoom } from "../shell/message-room.ts";
import { PlatformSymbol } from "../shell/symbol.tsx";
import { IconButton } from "./controls.tsx";
import { closePlayer, togglePlay, usePlayerSession } from "./player-session.ts";

const miniHeight = 60;
const cover = 40;

/** Where the system has a tab bar accessory to hold the mini player (iOS 26 and later). */
export const hasTabBarAccessory =
  process.env.EXPO_OS === "ios" &&
  Number.parseInt(String(Platform.Version), 10) >= 26;

const isPad = Platform.OS === "ios" && Platform.isPad;

// The native tab bars' own heights, above the bottom safe area.
const tabBarHeight = process.env.EXPO_OS === "android" ? 80 : 49;

/** What the mini player takes from the tabs' pages: nothing where the system's accessory makes room for it. */
function useMiniPlayerInset() {
  const session = usePlayerSession();
  return session && !hasTabBarAccessory ? miniHeight : 0;
}

// The system's tab bar accessory, with the gap above the tab bar (iOS 26).
const accessoryHeight = 56;

/**
 * How far from the bottom of the window the tabs' bars reach: the tab bar
 * with the safe area below it, and the mini player above it. For use outside
 * the tabs, whose own safe area holds the tab bar on iOS.
 */
export function useTabBarsHeight() {
  const { bottom } = useSafeAreaInsets();
  const miniInset = useMiniPlayerInset();
  const accessory = usePlayerSession() !== null && hasTabBarAccessory;
  return bottom + tabBarHeight + miniInset + (accessory ? accessoryHeight : 0);
}

/**
 * How much room a tab's page leaves below its last row for the mini player and
 * for a message, as long as they are there. `scroll` goes to its scroll view,
 * `onScroll` is another listener for that. `covered` is how far from the
 * window's bottom the bars reach over the page.
 */
export function usePageEnd(onScroll?: OnScroll) {
  const { bottom } = useSafeAreaInsets();
  const miniPlayer = useMiniPlayerInset();
  // It leaves the height of a tab bar below it, also where an iPad has that at
  // the top.
  const miniInset =
    miniPlayer && isPad ? miniPlayer + tabBarHeight : miniPlayer;
  const barsHeight = useTabBarsHeight();
  // On iOS each tab has a safe area of its own, which holds the tab bar and
  // its accessory already, and no bar where the iPad has it at the top.
  const pageEnd =
    process.env.EXPO_OS === "ios" ? bottom + miniInset : barsHeight;
  const { room, scroll } = useMessageRoom(pageEnd, onScroll);
  return { inset: miniInset + room, scroll, covered: pageEnd };
}

/**
 * Cover, title, chapter (or that it waits for a connection), play/pause and
 * stop of the open audiobook; a tap opens the full player, which is swiped away
 * to come back here. Stop ends listening, keeps the place and removes the mini
 * player.
 */
export function MiniPlayerRow(): ReactNode {
  const colors = useColors();
  const styles = useThemed(themedStyles);
  const { t } = useTranslation("audiobooks");
  const session = usePlayerSession();
  if (!session) return null;
  const chapter = chapterAt(session.line, session.time);
  const chapterTitle =
    chapter.title ||
    (session.line.chapters.length > 0
      ? t("player.chapter", { number: chapter.index + 1 })
      : "");
  const secondLine = session.waiting ? t("player.waiting") : chapterTitle;

  return (
    <View style={styles.row}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${t("player.expand")}: ${session.title}`}
        onPress={() => router.push("/player")}
        style={styles.main}
      >
        {session.coverUri ? (
          <Image
            source={{ uri: session.coverUri }}
            style={styles.cover}
            accessibilityElementsHidden
          />
        ) : (
          <View
            style={[
              styles.cover,
              {
                backgroundColor: coverPlace(
                  session.bookId,
                  session.thumbnailUrl,
                ).backgroundColor,
              },
            ]}
          />
        )}
        <View style={styles.text}>
          <Text style={styles.title} numberOfLines={1}>
            {session.title}
          </Text>
          {secondLine !== "" && (
            <Text style={styles.chapter} numberOfLines={1}>
              {secondLine}
            </Text>
          )}
        </View>
      </Pressable>
      <IconButton
        symbol={session.playing ? "pause.fill" : "play.fill"}
        label={session.playing ? t("player.pause") : t("player.play")}
        onPress={togglePlay}
      />
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t("player.stop")}
        // 48 dp to touch, Android's minimum: on the left only up to the play
        // button, 8 dp away, and on the right into the row's padding.
        hitSlop={{ top: 10, bottom: 10, left: 8, right: 12 }}
        onPress={closePlayer}
        style={({ pressed }) => [styles.stop, pressed && styles.pressed]}
      >
        <PlatformSymbol name="xmark" size={12} color={colors.inkMuted} />
      </Pressable>
    </View>
  );
}

/** The mini player above the tab bar where the system has no accessory for it. */
export function MiniPlayerBar(): ReactNode {
  const styles = useThemed(themedStyles);
  const session = usePlayerSession();
  const { bottom } = useSafeAreaInsets();
  if (!session) return null;
  return (
    <View
      accessibilityViewIsModal={false}
      style={[styles.bar, { bottom: tabBarHeight + bottom }]}
    >
      <MiniPlayerRow />
    </View>
  );
}

const themedStyles = themed((colors) =>
  StyleSheet.create({
    bar: {
      position: "absolute",
      left: 0,
      right: 0,
      height: miniHeight,
      borderTopWidth: 1,
      borderTopColor: colors.border,
      backgroundColor: colors.surface,
    },
    row: {
      flex: 1,
      flexDirection: "row",
      alignItems: "center",
      paddingLeft: 14,
      paddingRight: 12,
      gap: 8,
    },
    stop: {
      width: 28,
      height: 28,
      borderRadius: 14,
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: colors.chip,
    },
    pressed: { opacity: 0.6 },
    main: { flex: 1, flexDirection: "row", alignItems: "center", gap: 12 },
    cover: { width: cover, height: cover, borderRadius: 4 },
    text: { flex: 1, gap: 1 },
    title: {
      fontSize: 15,
      lineHeight: 20,
      fontWeight: "600",
      color: colors.ink,
    },
    chapter: { fontSize: 13, lineHeight: 18, color: colors.inkMuted },
  }),
);
