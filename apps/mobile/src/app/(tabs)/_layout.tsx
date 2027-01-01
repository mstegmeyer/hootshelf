import { Stack, usePathname } from "expo-router";
import { NativeTabs } from "expo-router/native-tabs";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Platform, StatusBar, View } from "react-native";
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
import { useColors, useIsDark } from "../../use-colors.ts";
import { useLocalData } from "../../use-local-data.ts";
import { useToday } from "../../use-today.ts";

const isPad = Platform.OS === "ios" && Platform.isPad;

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
  const today = useToday();
  const { has } = useHeld();
  const needs = useLocalData((db) => todayNeeds(db, today, has).length);
  return (
    <View style={{ flex: 1 }}>
      <NoteTab />
      <StatusBarText />
      <NativeTabs
        // On an iPad they also stand over a book's colour, where green on glass is hard to read.
        tintColor={isPad ? colors.ink : colors.accent}
        indicatorColor={colors.accentTint}
        labelVisibilityMode="labeled"
        badgeBackgroundColor={colors.amber}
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
        <NativeTabs.Trigger name="journal">
          <NativeTabs.Trigger.Icon
            sf={{ default: "book.closed", selected: "book.closed.fill" }}
            md="auto_stories"
          />
          <NativeTabs.Trigger.Label>
            {t("nav.journal")}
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
        <NativeTabs.Trigger
          name="find"
          role={process.env.EXPO_OS === "ios" ? "search" : undefined}
        >
          {/* A search tab has the system's magnifier. */}
          {process.env.EXPO_OS !== "ios" && (
            <NativeTabs.Trigger.Icon md="search" />
          )}
          <NativeTabs.Trigger.Label>{t("nav.find")}</NativeTabs.Trigger.Label>
        </NativeTabs.Trigger>
      </NativeTabs>
      {!hasTabBarAccessory && <MiniPlayerBar />}
    </View>
  );
}
