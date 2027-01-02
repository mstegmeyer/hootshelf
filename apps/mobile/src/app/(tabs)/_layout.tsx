import { Stack, usePathname } from "expo-router";
import { NativeTabs } from "expo-router/native-tabs";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { StatusBar, View } from "react-native";
import { todayNeeds } from "../../data/today.ts";
import { useLoanReminders } from "../../features/loans/reminders.ts";
import {
  hasTabBarAccessory,
  MiniPlayerBar,
  MiniPlayerRow,
} from "../../features/player/mini-player.tsx";
import {
  restorePlayer,
  usePlayerSession,
} from "../../features/player/player-session.ts";
import { useQuickActionNavigation } from "../../features/quick-actions/quick-actions.ts";
import { isPageOfTab, noteTab } from "../../features/shell/chosen-book.ts";
import { useIsStatusBarLight } from "../../features/shell/status-bar.ts";
import { useHeld } from "../../features/sync/held.ts";
import { useRefreshTriggers } from "../../features/sync/refresh.ts";
import { useStatus } from "../../features/sync/status.ts";
import { useColors, useIsDark } from "../../use-colors.ts";
import { useLocalData } from "../../use-local-data.ts";
import { useToday } from "../../use-today.ts";

/** A component of its own, so that no navigation redraws the tabs. */
function NoteTab() {
  const pathname = usePathname();
  useEffect(() => noteTab(pathname), [pathname]);
  return null;
}

/** Of its own too, so that a change of the status bar does not redraw the tabs. */
function StatusBarText() {
  const isDark = useIsDark();
  const isWanted = useIsStatusBarLight();
  // A page under a sheet counts as left, and is still seen.
  const isSeen = isPageOfTab(usePathname());
  const [isLight, setLight] = useState(isWanted);
  if (isSeen && isLight !== isWanted) setLight(isWanted);
  return (
    <>
      <Stack.Screen
        options={{ statusBarStyle: isLight || isDark ? "light" : "dark" }}
      />
      {process.env.EXPO_OS === "android" && isLight && (
        <StatusBar barStyle="light-content" />
      )}
    </>
  );
}

export default function TabsLayout() {
  const colors = useColors();
  const { t } = useTranslation(["common", "people", "today"]);
  useRefreshTriggers();
  useQuickActionNavigation();
  useLoanReminders();
  // Bring back, paused, what was playing before the system ended the app.
  useEffect(() => {
    void restorePlayer();
  }, []);
  const playing = usePlayerSession() !== null;
  const { lines, badgeColor } = useStatus();
  const today = useToday();
  const { has } = useHeld();
  const needs = useLocalData((db) => todayNeeds(db, today, has).length);
  return (
    <View style={{ flex: 1 }}>
      <NoteTab />
      <StatusBarText />
      <NativeTabs
        tintColor={colors.accent}
        indicatorColor={colors.accentTint}
        labelVisibilityMode="labeled"
        // One colour for every badge: while something needs you, More's dot
        // takes it too.
        badgeBackgroundColor={needs > 0 ? colors.amber : badgeColor}
        badgeTextColor={colors.onAmber}
        backgroundColor={
          process.env.EXPO_OS === "android" ? colors.raised : undefined
        }
      >
        {hasTabBarAccessory && playing && (
          <NativeTabs.BottomAccessory>
            <MiniPlayerRow />
          </NativeTabs.BottomAccessory>
        )}
        <NativeTabs.Trigger
          name="(today)"
          // The badge alone says nothing to a screen reader.
          accessibilityLabel={
            needs > 0 ? t("today:badge", { count: needs }) : t("nav.today")
          }
        >
          <NativeTabs.Trigger.Icon
            sf={{ default: "book", selected: "book.fill" }}
            md="menu_book"
          />
          <NativeTabs.Trigger.Label>{t("nav.today")}</NativeTabs.Trigger.Label>
          {needs > 0 && (
            <NativeTabs.Trigger.Badge selectedBackgroundColor={colors.amber}>
              {String(needs)}
            </NativeTabs.Trigger.Badge>
          )}
        </NativeTabs.Trigger>
        <NativeTabs.Trigger name="library">
          <NativeTabs.Trigger.Icon
            sf={{ default: "books.vertical", selected: "books.vertical.fill" }}
            md="library_books"
          />
          <NativeTabs.Trigger.Label>
            {t("nav.library")}
          </NativeTabs.Trigger.Label>
        </NativeTabs.Trigger>
        <NativeTabs.Trigger name="people">
          <NativeTabs.Trigger.Icon
            sf={{ default: "person.2", selected: "person.2.fill" }}
            md="group"
          />
          <NativeTabs.Trigger.Label>
            {t("people:title")}
          </NativeTabs.Trigger.Label>
        </NativeTabs.Trigger>
        <NativeTabs.Trigger name="journal">
          <NativeTabs.Trigger.Icon
            sf={{ default: "book.closed", selected: "book.closed.fill" }}
            md="auto_stories"
          />
          <NativeTabs.Trigger.Label>
            {t("nav.journal")}
          </NativeTabs.Trigger.Label>
        </NativeTabs.Trigger>
        <NativeTabs.Trigger
          name="more"
          // The badge alone says nothing to a screen reader.
          accessibilityLabel={[
            t("nav.more"),
            ...lines.filter((line) => !line.action).map((line) => line.title),
          ].join(", ")}
        >
          <NativeTabs.Trigger.Icon
            // The bare ellipsis is so low that the badge would lie on its dots.
            sf={{
              default: "ellipsis.circle",
              selected: "ellipsis.circle.fill",
            }}
            md="more_horiz"
          />
          <NativeTabs.Trigger.Label>{t("nav.more")}</NativeTabs.Trigger.Label>
          {badgeColor && (
            <NativeTabs.Trigger.Badge selectedBackgroundColor={badgeColor} />
          )}
        </NativeTabs.Trigger>
      </NativeTabs>
      {!hasTabBarAccessory && <MiniPlayerBar />}
    </View>
  );
}
