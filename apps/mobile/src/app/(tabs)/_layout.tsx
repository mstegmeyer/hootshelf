import { NativeTabs } from "expo-router/native-tabs";
import { useEffect } from "react";
import { useTranslation } from "react-i18next";
import { View } from "react-native";
import { hasHousehold, rememberHousehold } from "../../data/household.ts";
import { useLoanReminders } from "../../features/loans/reminders.ts";
import {
  hasTabBarAccessory,
  MiniPlayerBar,
  MiniPlayerRow,
  useTabBarsHeight,
} from "../../features/player/mini-player.tsx";
import {
  restorePlayer,
  usePlayerSession,
} from "../../features/player/player-session.ts";
import { useQuickActionNavigation } from "../../features/quick-actions/quick-actions.ts";
import { SnackbarHost } from "../../features/shell/snackbar.tsx";
import { useRefreshTriggers } from "../../features/sync/refresh.ts";
import { useStatus } from "../../features/sync/status.ts";
import { localDb } from "../../local-db.ts";
import { useColors } from "../../use-colors.ts";
import { useLocalData } from "../../use-local-data.ts";

export default function TabsLayout() {
  const colors = useColors();
  const { t } = useTranslation();
  useRefreshTriggers();
  useQuickActionNavigation();
  useLoanReminders();
  // Bring back, paused, what was playing before the system ended the app.
  useEffect(() => {
    void restorePlayer();
  }, []);
  const playing = usePlayerSession() !== null;
  const tabBarsHeight = useTabBarsHeight();
  const household = useLocalData(hasHousehold);
  const { lines, badgeColor } = useStatus();
  // More lists Household from the last known answer until the members have
  // arrived.
  useEffect(() => {
    if (household !== null) rememberHousehold(localDb, household);
  }, [household]);

  return (
    <View style={{ flex: 1 }}>
      <NativeTabs
        tintColor={colors.accent}
        indicatorColor={colors.accentTint}
        labelVisibilityMode="labeled"
        badgeBackgroundColor={badgeColor}
        backgroundColor={
          process.env.EXPO_OS === "android" ? colors.ground : undefined
        }
      >
        {hasTabBarAccessory && playing && (
          <NativeTabs.BottomAccessory>
            <MiniPlayerRow />
          </NativeTabs.BottomAccessory>
        )}
        <NativeTabs.Trigger name="(library)">
          <NativeTabs.Trigger.Icon
            sf={{ default: "books.vertical", selected: "books.vertical.fill" }}
            md="library_books"
          />
          <NativeTabs.Trigger.Label>
            {t("nav.library")}
          </NativeTabs.Trigger.Label>
        </NativeTabs.Trigger>
        <NativeTabs.Trigger name="reading">
          <NativeTabs.Trigger.Icon
            sf={{ default: "book", selected: "book.fill" }}
            md="menu_book"
          />
          <NativeTabs.Trigger.Label>
            {t("nav.reading")}
          </NativeTabs.Trigger.Label>
        </NativeTabs.Trigger>
        <NativeTabs.Trigger name="loans">
          <NativeTabs.Trigger.Icon
            sf="arrow.left.arrow.right"
            md="swap_horiz"
          />
          <NativeTabs.Trigger.Label>{t("nav.loans")}</NativeTabs.Trigger.Label>
        </NativeTabs.Trigger>
        <NativeTabs.Trigger name="statistics">
          <NativeTabs.Trigger.Icon
            sf={{ default: "chart.bar", selected: "chart.bar.fill" }}
            md="bar_chart"
          />
          <NativeTabs.Trigger.Label>
            {t("nav.statistics")}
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
      <SnackbarHost bottom={tabBarsHeight} />
    </View>
  );
}
