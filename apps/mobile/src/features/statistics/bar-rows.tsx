import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { themed, useThemed } from "../../use-colors.ts";

/** One horizontal bar per row, as long as its books against the most, and a button. */
export function BarRows({
  rows,
  wideLabels = false,
}: {
  rows: {
    id?: string;
    label: string;
    books: number;
    /** Stands before the name; every row of a card has one, or none. */
    icon?: ReactNode;
    /** A grey bar, for what is not a value of its own. */
    muted?: boolean;
    onPress: () => void;
  }[];
  /** For names that may wrap, where years need only their own width. */
  wideLabels?: boolean;
}) {
  const styles = useThemed(themedStyles);
  const { t } = useTranslation("statistics");
  const max = Math.max(1, ...rows.map((row) => row.books));
  return (
    <View style={styles.rows}>
      {rows.map((row) => (
        <Pressable
          key={row.id ?? row.label}
          accessibilityRole="button"
          accessibilityLabel={t("charts.monthBooks", {
            month: row.label,
            count: row.books,
          })}
          hitSlop={rowGap / 2}
          onPress={row.onPress}
          style={({ pressed }) => [styles.row, pressed && styles.pressed]}
        >
          <View style={[styles.name, wideLabels && styles.wideName]}>
            {row.icon}
            <Text style={styles.label}>{row.label}</Text>
          </View>
          <View style={styles.barLine}>
            <View
              style={[
                styles.bar,
                row.muted && styles.mutedBar,
                { width: `${(row.books / max) * 88}%` },
              ]}
            />
            <Text style={styles.count}>{row.books}</Text>
          </View>
        </Pressable>
      ))}
    </View>
  );
}

const rowGap = 10;

const themedStyles = themed((colors) =>
  StyleSheet.create({
    rows: { gap: rowGap },
    row: { flexDirection: "row", alignItems: "center", gap: 12 },
    pressed: { opacity: 0.7 },
    name: { width: 76, flexDirection: "row", alignItems: "center", gap: 8 },
    wideName: { width: "40%", maxWidth: 176 },
    label: {
      flex: 1,
      fontSize: 13,
      lineHeight: 20,
      color: colors.inkMuted,
      fontVariant: ["tabular-nums"],
    },
    barLine: { flex: 1, flexDirection: "row", alignItems: "center", gap: 8 },
    bar: {
      height: 20,
      borderTopRightRadius: 4,
      borderBottomRightRadius: 4,
      backgroundColor: colors.accent,
    },
    mutedBar: { backgroundColor: colors.control },
    count: {
      fontSize: 13,
      lineHeight: 20,
      fontWeight: "600",
      color: colors.ink,
      fontVariant: ["tabular-nums"],
    },
  }),
);
