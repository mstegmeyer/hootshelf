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
  aside,
  children,
}: {
  title: string;
  /** Next to the heading, on the right where there is room. */
  aside?: ReactNode;
  children: ReactNode;
}) {
  return (
    <View style={styles.section}>
      <View style={styles.heading}>
        <Text style={sectionTitle} accessibilityRole="header">
          {title}
        </Text>
        {aside}
      </View>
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

// As wide as the web's, so the buttons go below where they do not fit beside.
const rowContent = { flexGrow: 1, flexBasis: 220, minWidth: 220 } as const;

/** Shared styles for a row in `Rows` (copies, e-books, audiobooks). */
export const rowStyles = StyleSheet.create({
  row: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    columnGap: 16,
    rowGap: 10,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  rowLine: { borderTopWidth: 1, borderTopColor: colors.border },
  rowMain: {
    ...rowContent,
    flexDirection: "row",
    alignItems: "center",
    gap: 16,
  },
  rowText: { ...rowContent, gap: 2 },
  rowTitle: {
    fontSize: 15,
    lineHeight: 20,
    fontWeight: "600",
    color: colors.ink,
  },
  rowDetail: { fontSize: 13, lineHeight: 18, color: colors.inkMuted },
  actions: { flexDirection: "row", gap: 8 },
});

const styles = StyleSheet.create({
  section: { gap: 8 },
  heading: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    justifyContent: "space-between",
    columnGap: 12,
  },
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
