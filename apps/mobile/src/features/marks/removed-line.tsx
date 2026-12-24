import { useTranslation } from "react-i18next";
import { Pressable, StyleSheet, Text, View } from "react-native";
import type { Notice } from "./notice.ts";

/** "Bookmark removed · Undo" at the foot of a sheet. */
export function RemovedLine({
  notice,
  ink,
  accent,
}: {
  notice: Notice;
  ink: string;
  accent: string;
}) {
  const { t } = useTranslation("marks");
  return (
    <View style={styles.line}>
      <Text style={[styles.text, { color: ink }]}>{t("removed")}</Text>
      <Pressable
        accessibilityRole="button"
        hitSlop={12}
        onPress={notice.onPress}
      >
        <Text style={[styles.text, styles.action, { color: accent }]}>
          {notice.label}
        </Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  line: {
    flexDirection: "row",
    justifyContent: "center",
    alignItems: "center",
    gap: 16,
    padding: 16,
  },
  text: { fontSize: 15 },
  action: { fontWeight: "600" },
});
