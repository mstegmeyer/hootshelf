import { toIsoDate } from "@hootshelf/core";
import {
  formatGoalPace,
  formatGoalProgress,
  goalActualPercent,
} from "@hootshelf/locales/goal-text";
import { router, Stack } from "expo-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { listFinished } from "../../data/reading.ts";
import { statistics } from "../../data/statistics.ts";
import { useFormat } from "../../format.ts";
import { themed, useColors, useThemed } from "../../use-colors.ts";
import { useLocalData } from "../../use-local-data.ts";
import { usePageEnd, useTabBarsHeight } from "../player/mini-player.tsx";
import { useSession } from "../session/session.ts";
import { useAboveKeyboard } from "../shell/above-keyboard.ts";
import { ReorderScroll } from "../shell/reorder-scroll.tsx";
import { SegmentedControl } from "../shell/segmented-control.tsx";
import { PlatformSymbol } from "../shell/symbol.tsx";
import { TwoPane } from "../shell/two-pane.tsx";
import { paceSymbol } from "../statistics/goal-card.tsx";
import { NotLoaded } from "../sync/not-loaded.tsx";
import { useLoadState, usePullToRefresh } from "../sync/refresh.ts";
import { AbandonedReads } from "./abandoned-reads.tsx";
import { CurrentReading } from "./current-reading.tsx";
import { FinishedReads } from "./finished-reads.tsx";
import { UpNext, WantSection } from "./want-to-read.tsx";

const segments = ["reading", "want", "finished", "abandoned"] as const;
type Segment = (typeof segments)[number];

/** The four reading lists of the web's Reading page at phone width. */
export function ReadingScreen() {
  const { t } = useTranslation("common");
  const state = useLoadState();
  return (
    <TwoPane tab="reading">
      {state === "loaded" ? (
        <ReadingLists />
      ) : (
        <NotLoaded state={state} title={t("nav.reading")} />
      )}
    </TwoPane>
  );
}

function ReadingLists() {
  const styles = useThemed(themedStyles);
  const colors = useColors();
  const { t } = useTranslation(["reading", "common"]);
  const { t: tStats } = useTranslation("statistics");
  const format = useFormat();
  const user = useSession().user;
  const today = new Date();
  const todayIso = toIsoDate(today);
  const year = today.getFullYear();
  const finished = useLocalData((db) =>
    listFinished(db, user?.id ?? "", year),
  ).total;
  const goal = useLocalData((db) =>
    user ? (statistics(db, user.id, year, todayIso)?.goal ?? null) : null,
  );
  const goalItems = goal
    ? [
        goal.books ? { kind: "books" as const, item: goal.books } : null,
        goal.pages ? { kind: "pages" as const, item: goal.pages } : null,
      ].filter((entry): entry is NonNullable<typeof entry> => entry !== null)
    : [];
  const openGoal = () =>
    router.push({
      pathname: "/reading-goal",
      params: { year: String(year) },
    });
  const [segment, setSegment] = useState<Segment>("reading");
  const { refreshing, onRefresh } = usePullToRefresh();
  const tabBarsHeight = useTabBarsHeight();
  const aboveKeyboard = useAboveKeyboard();
  const { inset, scroll } = usePageEnd(aboveKeyboard.onScroll);

  return (
    <>
      <Stack.Screen options={{ title: t("common:nav.reading") }} />
      <ReorderScroll
        {...aboveKeyboard}
        {...scroll}
        contentInsetAdjustmentBehavior="automatic"
        contentContainerStyle={[styles.content, { paddingBottom: 32 + inset }]}
        refreshing={refreshing}
        onRefresh={onRefresh}
        coveredBelow={tabBarsHeight}
      >
        <View style={styles.header}>
          {user && (
            <View style={styles.summary}>
              <Text style={styles.subtitle}>
                {t("subtitle", { name: user.name, count: finished, year })}
              </Text>
              <Pressable
                accessibilityRole="button"
                hitSlop={6}
                onPress={openGoal}
                style={({ pressed }) => [
                  styles.goalRow,
                  pressed && styles.pressed,
                ]}
              >
                {goalItems.length > 0 ? (
                  <>
                    {goalItems.map(({ kind, item }) => {
                      const progress = formatGoalProgress(
                        kind,
                        item,
                        tStats,
                        format.number,
                      );
                      const paceText = formatGoalPace(
                        kind,
                        item.pace,
                        tStats,
                        format.number,
                      );
                      const pct = format.number(goalActualPercent(item));
                      const symbol = paceSymbol(item.pace.status);
                      const iconColor =
                        item.pace.status === "behind"
                          ? colors.lent
                          : item.pace.status === "missed"
                            ? colors.inkMuted
                            : colors.accent;
                      return (
                        <View key={kind} style={styles.goalItem}>
                          {symbol && (
                            <PlatformSymbol
                              name={symbol}
                              size={13}
                              color={iconColor}
                            />
                          )}
                          <Text style={styles.goalLine}>
                            {progress} ({pct}%)
                            {paceText ? ` — ${paceText}` : ""}
                          </Text>
                        </View>
                      );
                    })}
                    <Text style={styles.goalAction}>{tStats("goal.edit")}</Text>
                  </>
                ) : (
                  <Text style={styles.goalAction}>
                    {tStats("goal.setForYear", { year })}
                  </Text>
                )}
              </Pressable>
            </View>
          )}
          <SegmentedControl
            label={t("tabs.label")}
            value={segment}
            options={segments.map((value) => ({
              value,
              label: t(`tabs.${value}`),
            }))}
            onChange={setSegment}
          />
        </View>
        {segment === "reading" && (
          <>
            <CurrentReading />
            <UpNext />
          </>
        )}
        {segment === "want" && (
          <>
            <WantSection reach="within" />
            <WantSection reach="wishlist" />
          </>
        )}
        {segment === "finished" && <FinishedReads />}
        {segment === "abandoned" && <AbandonedReads />}
      </ReorderScroll>
    </>
  );
}

const themedStyles = themed((colors) =>
  StyleSheet.create({
    content: { padding: 16, paddingBottom: 32, gap: 28 },
    header: { gap: 12 },
    summary: { gap: 4 },
    subtitle: { fontSize: 14, lineHeight: 20, color: colors.inkMuted },
    goalRow: {
      flexDirection: "row",
      flexWrap: "wrap",
      alignItems: "center",
      gap: 8,
    },
    goalItem: {
      flexShrink: 1,
      flexDirection: "row",
      alignItems: "center",
      gap: 5,
    },
    goalLine: {
      flexShrink: 1,
      fontSize: 13,
      lineHeight: 18,
      color: colors.inkMuted,
      fontVariant: ["tabular-nums"],
    },
    goalAction: {
      fontSize: 13,
      lineHeight: 18,
      fontWeight: "600",
      color: colors.accent,
    },
    pressed: { opacity: 0.7 },
  }),
);
