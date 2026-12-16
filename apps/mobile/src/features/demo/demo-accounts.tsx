import { useTranslation } from "react-i18next";
import { StyleSheet, Text, View } from "react-native";
import { fonts } from "../../theme.ts";
import { themed, useThemed } from "../../use-colors.ts";
import { SecondaryButton } from "../shell/form-controls.tsx";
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
      <Text style={styles.text}>{t("intro", { password: demo.password })}</Text>
      {demo.accounts.map((account) => (
        <View key={account.email} style={styles.account}>
          <Text style={styles.name}>
            {account.name}{" "}
            <Text style={styles.role}>{t(`roles.${account.role}`)}</Text>
          </Text>
          <Text style={styles.text}>{account.email}</Text>
          <SecondaryButton
            label={t("signInAs", { name: account.name })}
            disabled={disabled}
            onPress={() => onSignIn(account.email, demo.password)}
          />
        </View>
      ))}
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
      fontFamily: fonts.title,
      fontSize: 20,
      lineHeight: 26,
      color: colors.ink,
    },
    text: { fontSize: 15, lineHeight: 22, color: colors.inkMuted },
    account: {
      gap: 6,
      padding: 12,
      borderRadius: 10,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.surface,
    },
    name: {
      fontSize: 15,
      lineHeight: 22,
      fontWeight: "500",
      color: colors.ink,
    },
    role: { fontWeight: "400", color: colors.inkMuted },
  }),
);
