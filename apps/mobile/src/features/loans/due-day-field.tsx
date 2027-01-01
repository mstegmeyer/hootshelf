import { useTranslation } from "react-i18next";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { reminderAt } from "../../data/loan-reminders.ts";
import { themed, useThemed } from "../../use-colors.ts";
import { OptionalDateField } from "../shell/sheet.tsx";
import {
  allowInSettings,
  setLoanReminders,
  useRemindersState,
} from "./reminders.ts";

/** The day a loan ends, if one was agreed, and whether the phone reminds of it. */
export function DueDayField({
  value,
  onChange,
  minimumDate,
}: {
  value: string | null;
  onChange: (value: string | null) => void;
  minimumDate: string;
}) {
  const { t } = useTranslation("loans");
  return (
    <OptionalDateField
      label={t("edit.dueOn")}
      value={value}
      onChange={onChange}
      minimumDate={minimumDate}
      noneLabel={t("lend.noDueOn")}
      clearLabel={t("lend.removeDueOn")}
      note={value !== null && <ReminderNote dueOn={value} />}
    />
  );
}

/**
 * Says nothing for a day whose reminder time has passed, nor while nobody has
 * decided on reminders: saving the loan asks about them then.
 */
export function ReminderNote({ dueOn }: { dueOn: string }) {
  const styles = useThemed(themedStyles);
  const { t } = useTranslation(["loans", "scan"]);
  const state = useRemindersState();
  if (state === null || reminderAt(dueOn).getTime() <= Date.now()) return null;
  if (state === "on") {
    return (
      <Text style={[styles.text, styles.alone]}>{t("dueReminders.note")}</Text>
    );
  }
  const blocked = state === "blocked";
  return (
    <View style={styles.off}>
      <Text style={styles.text}>{t("dueReminders.off")}</Text>
      <Pressable
        accessibilityRole="button"
        onPress={() =>
          blocked ? allowInSettings() : void setLoanReminders(true)
        }
        style={styles.button}
      >
        <Text style={styles.buttonText}>
          {blocked ? t("scan:openSettings") : t("dueReminders.turnOn")}
        </Text>
      </Pressable>
    </View>
  );
}

const themedStyles = themed((colors) =>
  StyleSheet.create({
    text: { fontSize: 14, lineHeight: 20, color: colors.inkMuted },
    alone: { paddingVertical: 12 },
    off: {
      flexDirection: "row",
      flexWrap: "wrap",
      alignItems: "center",
      columnGap: 8,
    },
    button: { minHeight: 44, justifyContent: "center" },
    buttonText: {
      fontSize: 14,
      lineHeight: 20,
      fontWeight: "600",
      color: colors.accent,
    },
  }),
);
