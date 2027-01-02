import { useLayoutEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from "react-native";
import Animated, {
  type SharedValue,
  useAnimatedReaction,
  useAnimatedScrollHandler,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
} from "react-native-reanimated";
import { scheduleOnRN } from "react-native-worklets";
import { themed, useThemed } from "../../use-colors.ts";
import { feel } from "../shell/feel.ts";
import { pageMargin } from "../shell/layout.ts";
import { titleFont } from "../shell/title-font.ts";
import { pagerPlace } from "../today/pager-math.ts";

const yearWidth = 104;
const mostTextScale = 1.6;

/**
 * The years side by side, the latest on the right, to be swiped through: the
 * one in the middle is the one the Journal shows.
 */
export function YearBar({
  years,
  year,
  width,
  onChoose,
}: {
  /** In order of time. */
  years: number[];
  year: number;
  width: number;
  onChoose: (year: number) => void;
}) {
  const styles = useThemed(themedStyles);
  const { t } = useTranslation("journal");
  const { fontScale } = useWindowDimensions();
  const step = yearWidth * Math.max(1, Math.min(fontScale, mostTextScale));
  const count = years.length;
  const index = years.indexOf(year);
  const scroll = useRef<Animated.ScrollView>(null);
  const [start] = useState(index * step);
  const x = useSharedValue(start);
  // Only a hand chooses a year, not the bar when it is put in its place.
  const byHand = useSharedValue(false);

  const choose = (near: number) => {
    const next = years[near];
    if (next === undefined || next === year) return;
    feel("tick");
    onChoose(next);
  };
  const onScroll = useAnimatedScrollHandler({
    onBeginDrag: () => {
      byHand.value = true;
    },
    onScroll: (event) => {
      x.value = event.contentOffset.x;
    },
  });
  useAnimatedReaction(
    () => pagerPlace(x.value, step, count).near,
    (near, before) => {
      if (byHand.value && before !== null && near !== before) {
        scheduleOnRN(choose, near);
      }
    },
    [count, step, choose],
  );

  const moveTo = (to: number) => {
    byHand.value = true;
    scroll.current?.scrollTo({
      x: Math.min(count - 1, Math.max(0, to)) * step,
      animated: true,
    });
  };
  const settle = () => {
    byHand.value = false;
    x.value = index * step;
    scroll.current?.scrollTo({ x: index * step, animated: false });
  };
  // Somebody else has other years, and another visit begins with this one.
  const row = years.join();
  const isInMiddle = () => pagerPlace(x.value, step, count).near === index;
  // biome-ignore lint/correctness/useExhaustiveDependencies: a swipe has moved the bar already
  useLayoutEffect(settle, [row, step]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: as above
  useLayoutEffect(() => {
    if (!byHand.value && !isInMiddle()) settle();
  }, [year]);

  return (
    <View
      accessible
      accessibilityRole="adjustable"
      accessibilityLabel={t("chooseYear")}
      accessibilityValue={{ text: String(year) }}
      accessibilityActions={[{ name: "increment" }, { name: "decrement" }]}
      onAccessibilityAction={({ nativeEvent }) =>
        moveTo(index + (nativeEvent.actionName === "increment" ? 1 : -1))
      }
    >
      <Animated.ScrollView
        ref={scroll}
        horizontal
        contentOffset={{ x: start, y: 0 }}
        snapToInterval={step}
        decelerationRate="fast"
        showsHorizontalScrollIndicator={false}
        contentInsetAdjustmentBehavior="never"
        onScroll={onScroll}
        onContentSizeChange={() => {
          if (!byHand.value) settle();
        }}
        scrollEventThrottle={16}
        style={{ marginHorizontal: -pageMargin }}
        contentContainerStyle={{ paddingHorizontal: (width - step) / 2 }}
      >
        {years.map((each, at) => (
          <Pressable
            key={each}
            onPress={() => moveTo(at)}
            style={[styles.year, { width: step }]}
          >
            <Year at={at} x={x} step={step}>
              {each}
            </Year>
          </Pressable>
        ))}
      </Animated.ScrollView>
    </View>
  );
}

function Year({
  at,
  x,
  step,
  children,
}: {
  at: number;
  x: SharedValue<number>;
  step: number;
  children: number;
}) {
  const styles = useThemed(themedStyles);
  const isReduced = useReducedMotion();
  const style = useAnimatedStyle(() => {
    const near = Math.max(0, 1 - Math.abs(at - x.value / step));
    return {
      opacity: 0.6 + 0.4 * near,
      transform: [{ scale: isReduced ? 1 : 0.68 + 0.32 * near }],
    };
  });
  return (
    <Animated.View style={style}>
      <Text maxFontSizeMultiplier={mostTextScale} style={styles.number}>
        {children}
      </Text>
    </Animated.View>
  );
}

const themedStyles = themed((colors) =>
  StyleSheet.create({
    year: { minHeight: 48, alignItems: "center", justifyContent: "center" },
    number: {
      ...titleFont,
      fontSize: 30,
      lineHeight: 38,
      fontVariant: ["tabular-nums"],
      color: colors.ink,
    },
  }),
);
