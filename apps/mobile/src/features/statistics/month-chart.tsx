import { StyleSheet, Text, View } from "react-native";
import { useFormat } from "../../format.ts";
import { colors } from "../../theme.ts";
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
 * number; the chart reads out all of them as one element.
 */
export function MonthChart({
  title,
  unit,
  values,
  currentMonth,
}: {
  title: string;
  unit: string;
  values: number[];
  currentMonth: number | null;
}) {
  const format = useFormat();
  const max = Math.max(...values);
  const top = axisTop(max);
  const labelled = (value: number, month: number) =>
    value > 0 && (value === max || month === currentMonth);

  return (
    <Card title={title}>
      <View
        accessible
        accessibilityLabel={months
          .map(
            (month) =>
              `${format.month(month, "long")} ${format.number(values[month] ?? 0)} ${unit}`,
          )
          .join(", ")}
        style={styles.chart}
      >
        <View style={styles.plot}>
          {[0, 50, 100].map((at) => (
            <View key={at} style={[styles.gridLine, { top: `${at}%` }]}>
              <View style={at === 100 ? styles.baseline : styles.line} />
              <Text style={styles.axisLabel} numberOfLines={1}>
                {format.number((top * (100 - at)) / 100)}
              </Text>
            </View>
          ))}
          <View style={styles.bars}>
            {months.map((month) => {
              const value = values[month] ?? 0;
              return (
                <View key={month} style={styles.column}>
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
                </View>
              );
            })}
          </View>
        </View>
        <View style={styles.months}>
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

const styles = StyleSheet.create({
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
});
