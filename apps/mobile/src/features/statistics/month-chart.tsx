import { useTranslation } from "react-i18next";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useFormat } from "../../format.ts";
import { themed, useThemed } from "../../use-colors.ts";
import { Card } from "./card.tsx";

/** A round axis maximum whose half, the middle grid line, is whole too. */
function axisTop(max: number) {
  for (let scale = 1; ; scale *= 10) {
    for (const n of [2, 4, 6, 8, 10, 12, 16]) {
      if (n * scale >= max) return n * scale;
    }
  }
}

const months = Array.from({ length: 12 }, (_, month) => month);
const axisWidth = 44;
const plotHeight = 110;

/**
 * Thin bars per month. Only the highest months and the current one carry a
 * number; without `onSelectMonth` the chart reads out all of them as one
 * element. With `onSelectMonth`, which gets the month from 1 to 12, each month
 * with books is a button whose label counts books.
 */
export function MonthChart({
  title,
  unit,
  values,
  currentMonth,
  onSelectMonth,
}: {
  title: string;
  unit: string;
  values: number[];
  currentMonth: number | null;
  onSelectMonth?: (month: number) => void;
}) {
  const styles = useThemed(themedStyles);
  const { t } = useTranslation("statistics");
  const format = useFormat();
  const max = Math.max(...values);
  const top = axisTop(max);
  const labelled = (value: number, month: number) =>
    value > 0 && (value === max || month === currentMonth);
  const hasSelectable = Boolean(onSelectMonth) && values.some((v) => v > 0);

  return (
    <Card title={title}>
      <View
        accessible={!hasSelectable}
        accessibilityLabel={
          hasSelectable
            ? undefined
            : months
                .map(
                  (month) =>
                    `${format.month(month, "long")} ${format.number(values[month] ?? 0)} ${unit}`,
                )
                .join(", ")
        }
        style={styles.chart}
      >
        <View style={styles.plot}>
          {[0, 50, 100].map((at) => (
            <View
              key={at}
              style={[styles.gridLine, { top: `${at}%` }]}
              accessibilityElementsHidden={hasSelectable}
              importantForAccessibility={
                hasSelectable ? "no-hide-descendants" : "auto"
              }
            >
              <View style={at === 100 ? styles.baseline : styles.line} />
              <Text style={styles.axisLabel} numberOfLines={1}>
                {format.number((top * (100 - at)) / 100)}
              </Text>
            </View>
          ))}
          <View style={styles.bars}>
            {months.map((month) => {
              const value = values[month] ?? 0;
              const content = (
                <>
                  {labelled(value, month) && (
                    <Text
                      style={styles.value}
                      numberOfLines={1}
                      adjustsFontSizeToFit
                      minimumFontScale={0.6}
                    >
                      {format.number(value)}
                    </Text>
                  )}
                  <View
                    style={[styles.bar, { height: `${(value / top) * 100}%` }]}
                  />
                </>
              );
              if (onSelectMonth && value > 0) {
                return (
                  <Pressable
                    key={month}
                    accessibilityRole="button"
                    accessibilityLabel={t("charts.monthBooks", {
                      month: format.month(month, "long"),
                      count: value,
                    })}
                    onPress={() => onSelectMonth(month + 1)}
                    style={({ pressed }) => [
                      styles.column,
                      pressed && styles.pressed,
                    ]}
                  >
                    {content}
                  </Pressable>
                );
              }
              return (
                <View
                  key={month}
                  style={styles.column}
                  accessibilityElementsHidden={hasSelectable}
                  importantForAccessibility={
                    hasSelectable ? "no-hide-descendants" : "auto"
                  }
                >
                  {content}
                </View>
              );
            })}
          </View>
        </View>
        <View
          style={styles.months}
          accessibilityElementsHidden={hasSelectable}
          importantForAccessibility={
            hasSelectable ? "no-hide-descendants" : "auto"
          }
        >
          {months.map((month) => (
            <Text key={month} style={styles.month}>
              {format.month(month, "narrow")}
            </Text>
          ))}
        </View>
      </View>
    </Card>
  );
}

const themedStyles = themed((colors) =>
  StyleSheet.create({
    chart: { gap: 6, paddingTop: 14 },
    plot: { height: plotHeight, marginLeft: axisWidth },
    gridLine: { position: "absolute", left: 0, right: 0 },
    line: { height: 1, backgroundColor: colors.border },
    baseline: { height: 1, backgroundColor: colors.control },
    axisLabel: {
      position: "absolute",
      top: -8,
      left: -axisWidth,
      width: axisWidth - 8,
      fontSize: 11,
      lineHeight: 16,
      color: colors.inkMuted,
      textAlign: "right",
      fontVariant: ["tabular-nums"],
    },
    bars: { flexDirection: "row", height: plotHeight },
    column: {
      flex: 1,
      alignItems: "center",
      justifyContent: "flex-end",
      gap: 3,
    },
    pressed: { opacity: 0.7 },
    // As wide as its month, so that the numbers of neighbouring months never
    // overlap; a four-digit one shrinks to fit rather than being cut.
    value: {
      alignSelf: "stretch",
      textAlign: "center",
      fontSize: 11,
      lineHeight: 14,
      fontWeight: "600",
      color: colors.ink,
      fontVariant: ["tabular-nums"],
    },
    bar: {
      width: 12,
      borderTopLeftRadius: 4,
      borderTopRightRadius: 4,
      backgroundColor: colors.accent,
    },
    months: { flexDirection: "row", marginLeft: axisWidth },
    month: {
      flex: 1,
      fontSize: 11,
      lineHeight: 16,
      color: colors.inkMuted,
      textAlign: "center",
    },
  }),
);
