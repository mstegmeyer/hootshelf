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
  // The tab set must not change while the app opens: it starts from the last
  // known answer, and only a real change of the household alters it.
  useEffect(() => {
    if (household !== null) rememberHousehold(localDb, household);
  }, [household]);

  return (
    <View style={{ flex: 1 }}>
      <NativeTabs
        tintColor={colors.accent}
        indicatorColor={colors.accentTint}
        labelVisibilityMode="labeled"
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
        <NativeTabs.Trigger name="household" hidden={!household}>
          <NativeTabs.Trigger.Icon
            sf={{ default: "person.2", selected: "person.2.fill" }}
            md="group"
          />
          <NativeTabs.Trigger.Label>
            {t("nav.household")}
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
      </NativeTabs>
      {!hasTabBarAccessory && <MiniPlayerBar />}
      <SnackbarHost bottom={tabBarsHeight} />
    </View>
  );
}
