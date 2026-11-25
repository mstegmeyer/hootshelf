import { useTranslation } from "react-i18next";
import { StyleSheet, Text } from "react-native";
import { colors } from "../../theme.ts";

/**
 * Says why the actions next to it are disabled: they need the server, and
 * the app knows it cannot reach it (`useServerReachable`). Such actions stay
 * in place rather than disappear.
 */
export function NeedsServerHint() {
  const { t } = useTranslation("sync");
  return <Text style={styles.hint}>{t("needsServer")}</Text>;
}

const styles = StyleSheet.create({
  hint: {
    fontSize: 13,
    lineHeight: 18,
    color: colors.inkMuted,
    textAlign: "center",
  },
});
