import { Stack } from "expo-router";
import { useTranslation } from "react-i18next";
import { StyleSheet, View } from "react-native";
import {
  allowInSettings,
  setLoanReminders,
  useRemindersState,
} from "../loans/reminders.ts";
import { TextButton } from "../shell/form-controls.tsx";
import { readableColumn } from "../shell/layout.ts";
import { PageScroll } from "../shell/page-scroll.tsx";
import { SwitchSetting } from "../shell/switch-setting.tsx";

/** What this phone notifies of; the settings are the phone's own. */
export function NotificationsScreen() {
  const { t } = useTranslation(["notifications", "loans", "scan"]);
  const state = useRemindersState();
  const blocked = state === "blocked";

  return (
    <>
      <Stack.Screen options={{ title: t("title") }} />
      <PageScroll contentContainerStyle={styles.content}>
        <SwitchSetting
          title={t("loans:dueReminders.label")}
          hint={
            blocked
              ? t("loans:dueReminders.denied")
              : t("loans:dueReminders.hint")
          }
          value={state === "on"}
          disabled={blocked}
          onChange={(on) => void setLoanReminders(on)}
        />
        {blocked && (
          <View style={styles.openSettings}>
            <TextButton
              label={t("scan:openSettings")}
              onPress={allowInSettings}
            />
          </View>
        )}
      </PageScroll>
    </>
  );
}

const styles = StyleSheet.create({
  content: { ...readableColumn, padding: 16 },
  openSettings: { alignItems: "flex-start" },
});
