import type { ReactNode } from "react";
import { StyleSheet, Text, View } from "react-native";
import { themed, useThemed } from "../../use-colors.ts";
import { titleFont } from "../shell/title-font.ts";

/** A part of the Journal under its heading. */
export function JournalSection({
  title,
  aside,
  children,
}: {
  title: string;
  /** Beside the heading, on the right, or below it where there is no room. */
  aside?: ReactNode;
  children: ReactNode;
}) {
  const styles = useThemed(themedStyles);
  return (
    <View style={styles.section}>
      <View style={styles.heading}>
        <Text style={styles.title} accessibilityRole="header">
          {title}
        </Text>
        {aside}
      </View>
      {children}
    </View>
  );
}

const themedStyles = themed((colors) =>
  StyleSheet.create({
    section: { gap: 12 },
    heading: {
      flexDirection: "row",
      flexWrap: "wrap",
      alignItems: "center",
      justifyContent: "space-between",
      columnGap: 12,
    },
    title: { ...titleFont, fontSize: 22, lineHeight: 28, color: colors.ink },
  }),
);
