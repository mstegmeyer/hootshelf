import { StyleSheet, Text, View } from "react-native";
import { themed, useThemed } from "../../use-colors.ts";

/** One horizontal bar per row, as long as its books against the most. */
export function BarRows({
  rows,
  wideLabels = false,
}: {
  rows: { id?: string; label: string; books: number }[];
  /** For names that may wrap, where years need only their own width. */
  wideLabels?: boolean;
}) {
  const styles = useThemed(themedStyles);
  const max = Math.max(1, ...rows.map((row) => row.books));
  return (
    <View style={styles.rows}>
      {rows.map((row) => (
        <View
          key={row.id ?? row.label}
          accessible
          accessibilityLabel={`${row.label}, ${row.books}`}
          style={styles.row}
        >
          <Text style={[styles.label, wideLabels && styles.wideLabel]}>
            {row.label}
          </Text>
          <View style={styles.barLine}>
            <View
              style={[styles.bar, { width: `${(row.books / max) * 88}%` }]}
            />
            <Text style={styles.count}>{row.books}</Text>
          </View>
        </View>
      ))}
    </View>
  );
}

const themedStyles = themed((colors) =>
  StyleSheet.create({
    rows: { gap: 10 },
    row: { flexDirection: "row", alignItems: "center", gap: 12 },
    label: {
      width: 76,
      fontSize: 13,
      lineHeight: 20,
      color: colors.inkMuted,
      fontVariant: ["tabular-nums"],
    },
    wideLabel: { width: "40%", maxWidth: 176 },
    barLine: { flex: 1, flexDirection: "row", alignItems: "center", gap: 8 },
    bar: {
      height: 20,
      borderTopRightRadius: 4,
      borderBottomRightRadius: 4,
      backgroundColor: colors.accent,
    },
    count: {
      fontSize: 13,
      lineHeight: 20,
      fontWeight: "600",
      color: colors.ink,
      fontVariant: ["tabular-nums"],
    },
  }),
);
