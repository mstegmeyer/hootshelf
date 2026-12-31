import { useTranslation } from "react-i18next";
import { StyleSheet, Text } from "react-native";
import { themed, useThemed } from "../../use-colors.ts";

/** What an address without encryption means, shown only for one. */
export function PlainHttpNote({ origin }: { origin: string }) {
  const styles = useThemed(themedStyles);
  const { t } = useTranslation("connect");
  if (!origin.startsWith("http://")) return null;
  return <Text style={styles.note}>{t("plainHttp")}</Text>;
}

const themedStyles = themed((colors) =>
  StyleSheet.create({
    note: { fontSize: 14, lineHeight: 20, color: colors.ink },
  }),
);
