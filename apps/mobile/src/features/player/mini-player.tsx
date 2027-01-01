import { chapterAt } from "@hootshelf/core";
import { Image } from "expo-image";
import { router } from "expo-router";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Platform, Pressable, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { themed, useColors, useThemed } from "../../use-colors.ts";
import { coverPlace } from "../books/cover-place.ts";
import { feel } from "../shell/feel.ts";
import { type OnScroll, useMessageRoom } from "../shell/message-room.ts";
import { PlatformSymbol } from "../shell/symbol.tsx";
import { closePlayer, togglePlay, usePlayerSession } from "./player-session.ts";

const barHeight = 56;
/** What the bar and the gap around it take from a page. */
const miniHeight = barHeight + 8;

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
 * stop of the open audiobook, with its progress as a line; a tap opens the full
 * player, which is swiped away to come back here. Stop ends listening, keeps the
 * place and removes the mini player.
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
  const share = Math.min(1, session.time / Math.max(1, session.line.duration));
  const stop = () => {
    feel("press");
    closePlayer();
  };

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
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={
          session.playing ? t("player.pause") : t("player.play")
        }
        onPress={togglePlay}
        style={({ pressed }) => [styles.play, pressed && styles.pressed]}
      >
        <PlatformSymbol
          name={session.playing ? "pause.fill" : "play.fill"}
          size={20}
          color={colors.accent}
        />
      </Pressable>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t("player.stop")}
        onPress={stop}
        style={({ pressed }) => [styles.stop, pressed && styles.pressed]}
      >
        <PlatformSymbol name="xmark" size={16} color={colors.inkMuted} />
      </Pressable>
      <View style={styles.line} pointerEvents="none">
        <View style={[styles.heard, { width: `${share * 100}%` }]} />
      </View>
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
      style={[styles.bar, { bottom: tabBarHeight + bottom + 4 }]}
    >
      <MiniPlayerRow />
    </View>
  );
}

const themedStyles = themed((colors) =>
  StyleSheet.create({
    bar: {
      position: "absolute",
      left: 16,
      right: 16,
      height: barHeight,
      borderRadius: barHeight / 2,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.raised,
      boxShadow: "0 6px 16px -6px rgba(0, 0, 0, 0.35)",
    },
    row: {
      flex: 1,
      flexDirection: "row",
      alignItems: "center",
      paddingLeft: 12,
      paddingRight: 6,
      gap: 8,
    },
    play: {
      width: 44,
      height: 44,
      borderRadius: 22,
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: colors.accentTint,
    },
    // Close to the play button, and with the round end of the bar around it.
    stop: {
      width: 44,
      height: 48,
      marginLeft: -4,
      alignItems: "center",
      justifyContent: "center",
    },
    pressed: { opacity: 0.6 },
    main: {
      flex: 1,
      alignSelf: "stretch",
      flexDirection: "row",
      alignItems: "center",
      gap: 11,
    },
    cover: { width: 27, height: 40, borderRadius: 3 },
    text: { flex: 1 },
    title: {
      fontSize: 15,
      lineHeight: 19,
      fontWeight: "600",
      color: colors.ink,
    },
    chapter: { fontSize: 13, lineHeight: 17, color: colors.inkMuted },
    line: {
      position: "absolute",
      left: 24,
      right: 24,
      bottom: 0,
      height: 2.5,
      borderRadius: 2,
      overflow: "hidden",
      backgroundColor: colors.accentTint,
    },
    heard: { height: "100%", backgroundColor: colors.accent },
  }),
);
