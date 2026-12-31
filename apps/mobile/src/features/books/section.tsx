import type { ReactNode, Ref } from "react";
import { type HostInstance, StyleSheet, Text, View } from "react-native";
import { themed, useThemed } from "../../use-colors.ts";

export const sectionTitleStyle = themed(
  (colors) =>
    ({
      fontSize: 12,
      lineHeight: 18,
      fontWeight: "600",
      letterSpacing: 0.72,
      textTransform: "uppercase",
      color: colors.inkMuted,
    }) as const,
);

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
  const styles = useThemed(themedStyles);
  return (
    <View style={styles.section}>
      <View style={styles.heading}>
        <Text style={useThemed(sectionTitleStyle)} accessibilityRole="header">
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
  const styles = useThemed(themedStyles);
  return <View style={styles.rows}>{children}</View>;
}

/**
 * `Rows` of things that can be deleted, each with the line above it: the card
 * hides the topmost one, whichever row that belongs to. Drawn by all rows but
 * the first, a line would stay at the top once that one has closed.
 */
export function DeletableRows({ children }: { children: ReactNode }) {
  const styles = useThemed(themedStyles);
  return (
    <View style={[styles.rows, styles.clipped]}>
      <View style={styles.underBorder}>{children}</View>
    </View>
  );
}

/**
 * A file in `DeletableRows`: its icon, what it is, and its buttons on the same line
 * where they fit.
 */
export function FileLine({
  icon,
  title,
  titleRef,
  details,
  children,
}: {
  icon: ReactNode;
  title: string;
  titleRef?: Ref<HostInstance>;
  /** Lines under the title. */
  details?: ReactNode;
  /** The file's buttons. */
  children: ReactNode;
}) {
  const rowStyles = useThemed(rowStylesThemed);
  const styles = useThemed(themedStyles);
  return (
    <View style={[rowStyles.row, styles.file, rowStyles.rowLine]}>
      <View style={styles.fileIcon}>{icon}</View>
      <View style={styles.fileText}>
        <Text ref={titleRef} style={rowStyles.rowTitle}>
          {title}
        </Text>
        {details}
      </View>
      <View style={styles.fileButtons}>{children}</View>
    </View>
  );
}

/** What a section shows when it has nothing to list. */
export function NoneBox({ text }: { text: string }) {
  const styles = useThemed(themedStyles);
  return (
    <View style={styles.none}>
      <Text style={styles.noneText}>{text}</Text>
    </View>
  );
}

/** Shared styles for a row in `Rows` (copies, files). */
export const rowStylesThemed = themed((colors) =>
  StyleSheet.create({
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
    // As wide as the web's, so the buttons go below where they do not fit beside.
    rowText: { flexGrow: 1, flexBasis: 220, minWidth: 220, gap: 2 },
    /** A row's pictogram beside its texts, in place of `rowText`. */
    rowMain: {
      flexGrow: 1,
      flexBasis: 220,
      minWidth: 220,
      flexDirection: "row",
      alignItems: "center",
      gap: 16,
    },
    rowBeside: { flex: 1, gap: 2 },
    rowTitle: {
      fontSize: 15,
      lineHeight: 20,
      fontWeight: "600",
      color: colors.ink,
    },
    rowDetail: { fontSize: 13, lineHeight: 18, color: colors.inkMuted },
    actions: { flexDirection: "row", gap: 8 },
  }),
);

const themedStyles = themed((colors) =>
  StyleSheet.create({
    file: { columnGap: 12, paddingVertical: 8 },
    // As wide as `FileStatusIcon`, so that the titles of all rows line up.
    fileIcon: { width: 28, alignItems: "center" },
    fileText: { flexGrow: 1, flexBasis: 90, gap: 2 },
    fileButtons: {
      flexShrink: 1,
      flexDirection: "row",
      alignItems: "center",
      gap: 8,
      marginLeft: "auto",
    },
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
    clipped: { overflow: "hidden" },
    underBorder: { marginTop: -1 },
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
  }),
);
