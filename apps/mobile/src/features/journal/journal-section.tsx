import type { ReactNode } from "react";
import { StyleSheet, Text, View } from "react-native";
import { themed, useThemed } from "../../use-colors.ts";
import { titleFont } from "../shell/title-font.ts";

/** A part of the Journal under its heading. */
export function JournalSection({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  const styles = useThemed(themedStyles);
  return (
    <View style={styles.section}>
      <Text style={styles.title} accessibilityRole="header">
        {title}
      </Text>
      {children}
    </View>
  );
}

const themedStyles = themed((colors) =>
  StyleSheet.create({
    section: { gap: 12 },
    title: { ...titleFont, fontSize: 22, lineHeight: 28, color: colors.ink },
  }),
);
