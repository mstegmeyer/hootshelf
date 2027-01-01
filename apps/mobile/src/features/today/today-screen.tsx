import { Stack, useIsFocused } from "expo-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import {
  type LayoutChangeEvent,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { waitingCount } from "../../data/queue-list.ts";
import { listCurrent } from "../../data/reading.ts";
import { corners, lightColors } from "../../theme.ts";
import { themed, useColors, useThemed } from "../../use-colors.ts";
import { useLocalData } from "../../use-local-data.ts";
import { usePageEnd } from "../player/mini-player.tsx";
import { useIsCleared } from "../reading/clear-status.ts";
import { useSession } from "../session/session.ts";
import { useAboveKeyboard } from "../shell/above-keyboard.ts";
import { pageMargin } from "../shell/layout.ts";
import { useIsBeside, usePaneWidth } from "../shell/pane-width.tsx";
import { useHasSideBar } from "../shell/side-space.tsx";
import { useLightStatusBar } from "../shell/status-bar.ts";
import { TwoPane } from "../shell/two-pane.tsx";
import { NotLoaded } from "../sync/not-loaded.tsx";
import {
  useLoadState,
  usePullToRefresh,
  useSyncState,
} from "../sync/refresh.ts";
import { GoalCard } from "./goal-card.tsx";
import { Head, Hero } from "./hero.tsx";
import { InTheHouse } from "./in-the-house.tsx";
import { NeedsYou } from "./needs-you.tsx";

/** The app's start page: what one reads, what needs one, and the household. */
export function TodayScreen() {
  const state = useLoadState();
  return (
    <TwoPane tab="today">
      {state === "loaded" ? <Today /> : <NotLoadedToday state={state} />}
    </TwoPane>
  );
}

/**
 * With your picture, the only way to "You": without it nobody could sign out or
 * change the address while the library does not load.
 */
function NotLoadedToday({ state }: { state: "loading" | "failed" }) {
  const styles = useThemed(themedStyles);
  const colors = useColors();
  const { t } = useTranslation("common");
  const { top } = useSafeAreaInsets();
  return (
    <View style={[styles.notLoaded, { paddingTop: top }]}>
      <Head color={colors.ink} />
      <View style={styles.notices}>
        <OutOfReach />
      </View>
      <NotLoaded state={state} title={t("nav.today")} />
    </View>
  );
}

function Today() {
  const styles = useThemed(themedStyles);
  const userId = useSession().user?.id ?? "";
  const isCleared = useIsCleared();
  const items = useLocalData((db) => listCurrent(db, userId)).items.filter(
    ({ id }) => !isCleared({ id, status: "reading" }),
  );
  const { top } = useSafeAreaInsets();
  const isBeside = useIsBeside();
  const width = usePaneWidth();
  const isFocused = useIsFocused();
  const [headHeight, setHeadHeight] = useState(0);
  const [isPast, setPast] = useState(false);
  const aboveKeyboard = useAboveKeyboard();
  const { inset, scroll } = usePageEnd((event) => {
    aboveKeyboard.onScroll?.(event);
    setPast(event.nativeEvent.contentOffset.y > headHeight - top);
  });
  const { refreshing, onRefresh } = usePullToRefresh();
  // iOS keeps the scrolled page clear of the status bar and the tab bar itself.
  const headTop = process.env.EXPO_OS === "ios" ? 0 : top;
  // White over the head, and the system's choice everywhere else. Beside a
  // book the status bar is over both, so the head begins below it; a side bar
  // stands beside the head.
  const hasSideBar = useHasSideBar();
  useLightStatusBar(isFocused && !isBeside && !isPast && !hasSideBar);

  return (
    <>
      <Stack.Screen options={{ headerShown: false }} />
      <ScrollView
        {...aboveKeyboard}
        {...scroll}
        contentInsetAdjustmentBehavior="automatic"
        contentContainerStyle={{ paddingBottom: 32 + inset }}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            tintColor={isBeside ? undefined : lightColors.white}
          />
        }
      >
        <View
          style={isBeside && { marginTop: headTop }}
          onLayout={({ nativeEvent }: LayoutChangeEvent) =>
            setHeadHeight(nativeEvent.layout.height)
          }
        >
          <Hero
            items={items}
            width={width}
            isBeside={isBeside}
            top={isBeside ? 0 : headTop}
          />
        </View>
        <View style={styles.sheet}>
          <OutOfReach />
          <NeedsYou />
          <GoalCard />
          <InTheHouse />
        </View>
      </ScrollView>
      {/* Or the cards would run under the clock once the stage has gone. */}
      {isPast && (
        <View
          style={[styles.underStatusBar, { height: top }]}
          pointerEvents="none"
        />
      )}
    </>
  );
}

/** Says that the server is away, or that app or server need an update. */
function OutOfReach() {
  const styles = useThemed(themedStyles);
  const { t } = useTranslation(["today", "sync"]);
  const { offline, update } = useSyncState();
  const waiting = useLocalData(waitingCount);
  const lines = [
    offline && (waiting > 0 ? t("waiting", { count: waiting }) : t("offline")),
    update &&
      `${t(update === "app" ? "sync:status.updateApp" : "sync:status.updateServer")}. ${t(update === "app" ? "sync:status.updateAppHint" : "sync:status.updateServerHint")}`,
  ].filter(Boolean);
  return lines.map((line) => (
    <View key={String(line)} style={styles.away}>
      <Text style={styles.awayText}>{line}</Text>
    </View>
  ));
}

const themedStyles = themed((colors) =>
  StyleSheet.create({
    sheet: {
      gap: 24,
      marginTop: -24,
      paddingTop: 24,
      paddingHorizontal: pageMargin,
      borderTopLeftRadius: corners.sheet,
      borderTopRightRadius: corners.sheet,
      backgroundColor: colors.surface,
    },
    underStatusBar: {
      position: "absolute",
      top: 0,
      left: 0,
      right: 0,
      backgroundColor: colors.surface,
    },
    notLoaded: { flex: 1 },
    notices: { gap: 12, paddingHorizontal: pageMargin },
    away: {
      padding: 14,
      borderRadius: 18,
      backgroundColor: colors.lentTint,
    },
    awayText: { fontSize: 15, lineHeight: 20, color: colors.ink },
  }),
);
