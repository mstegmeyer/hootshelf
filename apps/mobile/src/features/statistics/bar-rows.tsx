import { useTranslation } from "react-i18next";
import {
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from "react-native";
import { useFormat } from "../../format.ts";
import { themed, useThemed } from "../../use-colors.ts";
import { ordinaryTextScale } from "../shell/layout.ts";

/** One horizontal bar per row, as long as its books against the most, and a button. */
export function BarRows({
  rows,
  wideLabels = false,
}: {
  rows: {
    id?: string;
    label: string;
    books: number;
    onPress: () => void;
  }[];
  /** For names that may wrap, where years need only their own width. */
  wideLabels?: boolean;
}) {
  const styles = useThemed(themedStyles);
  const { t } = useTranslation("statistics");
  const format = useFormat();
  // Beside its bar a large name would break within a word.
  const stacked = useWindowDimensions().fontScale > ordinaryTextScale;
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
          onPress={row.onPress}
          style={({ pressed }) => [
            styles.row,
            stacked && styles.stacked,
            pressed && styles.pressed,
          ]}
        >
          <Text
            style={[
              styles.label,
              !stacked && (wideLabels ? styles.wideLabel : styles.beside),
            ]}
          >
            {row.label}
          </Text>
          <View style={[styles.barLine, !stacked && styles.fill]}>
            {/* The bars share what the number leaves, whatever its size. */}
            <View style={[styles.bar, { flexGrow: row.books / max }]} />
            <Text style={styles.count}>{format.number(row.books)}</Text>
            <View style={{ flexGrow: 1 - row.books / max }} />
          </View>
        </Pressable>
      ))}
    </View>
  );
}

const themedStyles = themed((colors) =>
  StyleSheet.create({
    rows: { marginVertical: -4 },
    row: {
      flexDirection: "row",
      alignItems: "center",
      gap: 12,
      minHeight: 38,
      paddingVertical: 4,
    },
    stacked: { flexDirection: "column", alignItems: "stretch", gap: 2 },
    pressed: { opacity: 0.7 },
    beside: { width: 76 },
    wideLabel: { width: "40%", maxWidth: 176 },
    label: {
      fontSize: 15,
      lineHeight: 20,
      color: colors.ink,
      fontVariant: ["tabular-nums"],
    },
    barLine: { flexDirection: "row", alignItems: "center" },
    fill: { flex: 1 },
    bar: {
      height: 16,
      borderTopRightRadius: 4,
      borderBottomRightRadius: 4,
      backgroundColor: colors.chartRead,
    },
    count: {
      marginLeft: 9,
      fontSize: 15,
      lineHeight: 20,
      fontWeight: "600",
      color: colors.ink,
      fontVariant: ["tabular-nums"],
    },
  }),
);
