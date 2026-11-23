import { Stack } from "expo-router";
import { useTranslation } from "react-i18next";
import { StyleSheet, Text, View } from "react-native";
import { colors } from "../../theme.ts";

/** A tab whose screen is not built yet. */
export function EmptyTab({ title }: { title: string }) {
  const { t } = useTranslation();
  return (
    <>
      <Stack.Screen options={{ title }} />
      <View style={styles.content}>
        <Text style={styles.text}>{t("pages.empty")}</Text>
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  content: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: 24,
  },
  text: { fontSize: 15, lineHeight: 22, color: colors.inkMuted },
});
