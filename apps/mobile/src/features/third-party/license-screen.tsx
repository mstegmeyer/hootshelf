import { withoutLineBreaks } from "@hootshelf/core";
import { Stack, useLocalSearchParams } from "expo-router";
import { useTranslation } from "react-i18next";
import { Linking, StyleSheet, Text } from "react-native";
import { themed, useThemed } from "../../use-colors.ts";
import { readableColumn } from "../shell/layout.ts";
import { PageScroll } from "../shell/page-scroll.tsx";
import { software } from "./software.ts";

/** The licence of one piece of software, or the way to its terms. */
export function LicenseScreen() {
  const styles = useThemed(themedStyles);
  const { t } = useTranslation("third-party");
  const { name, license } = useLocalSearchParams<{
    name: string;
    license: string;
  }>();
  const shown = software().find(
    (it) => it.name === name && it.license === license,
  );
  if (!shown) return null;
  const { url, closed, text } = shown;

  return (
    <>
      <Stack.Screen options={{ title: name }} />
      <PageScroll contentContainerStyle={styles.content}>
        <Text style={styles.license}>{license}</Text>
        {closed && <Text style={styles.text}>{t("notOpenSource")}</Text>}
        <Text
          accessibilityRole="link"
          onPress={() => Linking.openURL(url)}
          style={styles.link}
        >
          {closed ? t("terms") : t("website")}
        </Text>
        {text && (
          <Text selectable style={styles.text}>
            {withoutLineBreaks(text)}
          </Text>
        )}
      </PageScroll>
    </>
  );
}

const themedStyles = themed((colors) =>
  StyleSheet.create({
    content: { ...readableColumn, padding: 16, gap: 12 },
    license: { fontSize: 15, lineHeight: 20, color: colors.ink },
    link: { fontSize: 15, lineHeight: 24, color: colors.accent },
    text: { fontSize: 13, lineHeight: 19, color: colors.inkMuted },
  }),
);
