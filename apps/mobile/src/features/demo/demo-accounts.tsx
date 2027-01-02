import { useTranslation } from "react-i18next";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { corners } from "../../theme.ts";
import { themed, useThemed } from "../../use-colors.ts";
import { titleFont } from "../shell/title-font.ts";
import type { DemoInfo } from "./demo.ts";

/** The demo logins offered under the sign-in form. */
export function DemoAccounts({
  demo,
  disabled,
  onSignIn,
}: {
  demo: DemoInfo;
  disabled: boolean;
  onSignIn: (email: string, password: string) => void;
}) {
  const styles = useThemed(themedStyles);
  const { t } = useTranslation("demo");
  return (
    <View style={styles.box}>
      <Text style={styles.title} accessibilityRole="header">
        {t("title")}
      </Text>
      <Text style={styles.text}>{t("intro")}</Text>
      <View style={styles.accounts}>
        {demo.accounts.map((account) => (
          <Pressable
            key={account.email}
            accessibilityRole="button"
            accessibilityLabel={`${t("signInAs", { name: account.name })}, ${t(`roles.${account.role}`)}`}
            accessibilityState={{ disabled }}
            disabled={disabled}
            onPress={() => onSignIn(account.email, demo.password)}
            style={({ pressed }) => [
              styles.account,
              account.role === "admin" && styles.wide,
              pressed && styles.pressed,
              disabled && styles.disabled,
            ]}
          >
            <Text style={styles.name}>{account.name}</Text>
            <Text style={styles.text}>{t(`roles.${account.role}`)}</Text>
          </Pressable>
        ))}
      </View>
      <Text style={styles.text}>{t("reset")}</Text>
    </View>
  );
}

const themedStyles = themed((colors) =>
  StyleSheet.create({
    box: {
      gap: 12,
      marginTop: 8,
      paddingTop: 24,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: colors.border,
    },
    title: {
      ...titleFont,
      fontSize: 20,
      lineHeight: 26,
      color: colors.ink,
    },
    text: { fontSize: 15, lineHeight: 22, color: colors.inkMuted },
    accounts: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
    account: {
      flexDirection: "row",
      flexWrap: "wrap",
      alignItems: "center",
      alignContent: "center",
      justifyContent: "space-between",
      columnGap: 8,
      flexGrow: 1,
      flexBasis: "45%",
      minHeight: 48,
      paddingHorizontal: 12,
      paddingVertical: 6,
      borderRadius: corners.button,
      borderWidth: 1,
      borderColor: colors.control,
      backgroundColor: colors.surface,
    },
    wide: { flexBasis: "100%" },
    pressed: { backgroundColor: colors.ground },
    disabled: { opacity: 0.6 },
    name: {
      fontSize: 15,
      lineHeight: 22,
      fontWeight: "500",
      color: colors.ink,
    },
  }),
);
