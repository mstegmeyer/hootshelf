import {
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from "react-native";
import Animated, {
  Easing,
  useAnimatedStyle,
  withTiming,
} from "react-native-reanimated";
import { useFormat } from "../../format.ts";
import { themed, useThemed } from "../../use-colors.ts";

/** Room for "100 Std.", the longest label in any language. */
const axisLabelWidth = 50;

/** A round axis maximum whose half, the middle grid line, is whole too. */
function axisTop(max: number) {
  for (let scale = 1; ; scale *= 10) {
    for (const n of [2, 4, 6, 8, 10, 12, 16]) {
      if (n * scale >= max) return n * scale;
    }
  }
}

const months = Array.from({ length: 12 }, (_, month) => month);
const plotHeight = 118;
/** Beyond this the letters of neighbouring months would touch. */
const largestText = 1.5;
/** Of a month with the least that there is, so that it does not look empty. */
const leastBar = 2;

/** How the bars grow when the chart shows another year or person. */
export const chartGrowth = { duration: 400, easing: Easing.out(Easing.cubic) };

/**
 * One bar per month, and over the highest its number, `topLabel`. Each month
 * with a bar is a button, named by `monthLabel`, which gets the month from 0
 * and its name; `onSelectMonth` gets it from 1 to 12. At least one month has to
 * have something.
 */
export function MonthChart({
  values,
  color,
  topLabel,
  axisLabel,
  monthLabel,
  onSelectMonth,
}: {
  values: number[];
  color: string;
  topLabel: string;
  axisLabel: (value: number) => string;
  monthLabel: (month: number, name: string) => string;
  onSelectMonth: (month: number) => void;
}) {
  const styles = useThemed(themedStyles);
  const format = useFormat();
  const textScale = Math.min(useWindowDimensions().fontScale, largestText);
  const max = Math.max(...values);
  const top = axisTop(max);
  const highest = values.indexOf(max);
  const axisWidth = axisLabelWidth * textScale + 8;

  return (
    <View style={[styles.chart, { paddingTop: 24 * textScale + 4 }]}>
      <View style={[styles.plot, { marginLeft: axisWidth }]}>
        <View style={StyleSheet.absoluteFill} {...unheard}>
          {[0, 50, 100].map((at) => (
            <View key={at} style={[styles.gridLine, { top: `${at}%` }]}>
              <View style={at === 100 ? styles.baseline : styles.line} />
              <Text
                maxFontSizeMultiplier={largestText}
                numberOfLines={1}
                style={[
                  styles.axisLabel,
                  {
                    top: -8 * textScale,
                    left: -axisWidth,
                    width: axisWidth - 8,
                  },
                ]}
              >
                {axisLabel((top * (100 - at)) / 100)}
              </Text>
            </View>
          ))}
        </View>
        <View style={styles.columns}>
          {months.map((month) => {
            if (!values[month])
              return <View key={month} style={styles.column} />;
            return (
              <Pressable
                key={month}
                accessibilityRole="button"
                accessibilityLabel={monthLabel(
                  month,
                  format.month(month, "long"),
                )}
                onPress={() => onSelectMonth(month + 1)}
                style={({ pressed }) => [
                  styles.column,
                  pressed && styles.pressed,
                ]}
              />
            );
          })}
        </View>
        {/* Apart from the buttons, so that a month which gets its first bar
            lets it grow too. */}
        <View style={styles.bars} pointerEvents="none">
          {months.map((month) => (
            <Bar key={month} share={(values[month] ?? 0) / top} color={color} />
          ))}
        </View>
        <Text
          {...unheard}
          pointerEvents="none"
          maxFontSizeMultiplier={largestText}
          numberOfLines={1}
          adjustsFontSizeToFit
          minimumFontScale={0.6}
          style={[
            styles.topLabel,
            {
              bottom: (max / top) * plotHeight + 4,
              // As wide as three months, and never beyond the chart's sides.
              left: `${(Math.min(Math.max(highest - 1, 0), 9) / 12) * 100}%`,
              textAlign:
                highest === 0 ? "left" : highest === 11 ? "right" : "center",
            },
          ]}
        >
          {topLabel}
        </Text>
      </View>
      <View style={[styles.months, { marginLeft: axisWidth }]} {...unheard}>
        {months.map((month) => (
          <Text
            key={month}
            maxFontSizeMultiplier={largestText}
            style={styles.month}
          >
            {format.month(month, "narrow")}
          </Text>
        ))}
      </View>
    </View>
  );
}

/** What the buttons of the months already say. */
const unheard = {
  accessibilityElementsHidden: true,
  importantForAccessibility: "no-hide-descendants",
} as const;

function Bar({ share, color }: { share: number; color: string }) {
  const styles = useThemed(themedStyles);
  const height = share > 0 ? Math.max(share * plotHeight, leastBar) : 0;
  // Drawn at full height and slid up, so that growing lays nothing out anew.
  const grown = useAnimatedStyle(() => ({
    transform: [{ translateY: withTiming(plotHeight - height, chartGrowth) }],
  }));
  return (
    <View style={styles.barColumn}>
      <Animated.View style={[styles.bar, { backgroundColor: color }, grown]} />
    </View>
  );
}

const themedStyles = themed((colors) =>
  StyleSheet.create({
    chart: { gap: 6 },
    plot: { height: plotHeight },
    gridLine: { position: "absolute", left: 0, right: 0 },
    line: { height: 1, backgroundColor: colors.border },
    baseline: { height: 1, backgroundColor: colors.control },
    axisLabel: {
      position: "absolute",
      fontSize: 12,
      lineHeight: 16,
      color: colors.inkMuted,
      textAlign: "right",
      fontVariant: ["tabular-nums"],
    },
    columns: { ...StyleSheet.absoluteFill, flexDirection: "row" },
    column: { flex: 1, borderRadius: 8 },
    pressed: { backgroundColor: colors.chip },
    bars: {
      ...StyleSheet.absoluteFill,
      flexDirection: "row",
      overflow: "hidden",
    },
    barColumn: { flex: 1, alignItems: "center", paddingHorizontal: 2 },
    bar: {
      width: "100%",
      maxWidth: 24,
      height: plotHeight,
      borderTopLeftRadius: 4,
      borderTopRightRadius: 4,
    },
    topLabel: {
      position: "absolute",
      width: "25%",
      fontSize: 14,
      lineHeight: 18,
      fontWeight: "600",
      color: colors.ink,
      fontVariant: ["tabular-nums"],
    },
    months: { flexDirection: "row" },
    month: {
      flex: 1,
      fontSize: 13,
      lineHeight: 18,
      color: colors.inkMuted,
      textAlign: "center",
    },
  }),
);
