import type { ReactNode } from "react";
import { StyleSheet, Text, View } from "react-native";
import { colors } from "../../theme.ts";

export const sectionTitle = {
  fontSize: 12,
  lineHeight: 18,
  fontWeight: "600",
  letterSpacing: 0.72,
  textTransform: "uppercase",
  color: colors.inkMuted,
} as const;

/** A part of the book page under a small capitalised heading. */
export function Section({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  return (
    <View style={styles.section}>
      <Text style={sectionTitle} accessibilityRole="header">
        {title}
      </Text>
      {children}
    </View>
  );
}

/** A list in a white card, one row under the other. */
export function Rows({ children }: { children: ReactNode }) {
  return <View style={styles.rows}>{children}</View>;
}

/** What a section shows when it has nothing to list. */
export function NoneBox({ text }: { text: string }) {
  return (
    <View style={styles.none}>
      <Text style={styles.noneText}>{text}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  section: { gap: 8 },
  rows: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
    backgroundColor: colors.surface,
  },
  none: {
    paddingHorizontal: 16,
    paddingVertical: 24,
    borderWidth: 1,
    borderStyle: "dashed",
    borderColor: colors.border,
    borderRadius: 12,
    backgroundColor: colors.surface,
  },
  noneText: {
    fontSize: 14,
    lineHeight: 20,
    color: colors.inkMuted,
    textAlign: "center",
  },
});
