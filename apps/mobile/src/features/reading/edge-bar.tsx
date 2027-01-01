import { useLayoutEffect } from "react";
import { StyleSheet, Text, View } from "react-native";
import Animated, {
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSpring,
  withTiming,
} from "react-native-reanimated";
import type { Colors } from "../../theme.ts";
import { themed, useThemed } from "../../use-colors.ts";
import { buttonSpring } from "../shell/form-controls.tsx";

const settling = { duration: 520, easing: Easing.out(Easing.cubic) };
const grip = 6;

/**
 * The book seen from the side, with a grip at the place reached. While `held`
 * it swells and tells the place above the grip. In the layout it is no taller
 * than a plain progress bar: the rest is drawn over what is around it.
 */
export function EdgeBar({
  share,
  held,
  place,
  onWidth,
  colors,
  ticks,
  marks,
}: {
  /** How much of the book lies behind the reader, from 0 to 1. */
  share: number;
  held: boolean;
  place: string;
  onWidth: (width: number) => void;
  /** For a bar on a room, which has colours of its own. */
  colors?: Colors;
  /** Where chapters begin, as shares: the bar is cut there instead of ruled into pages. */
  ticks?: number[];
  /** Places to point at under the bar, as shares. */
  marks?: number[];
}) {
  const themedSheet = useThemed(themedStyles);
  const styles = colors ? sheet(colors) : themedSheet;
  const swell = useReducedMotion() ? 0 : 8;
  const at = useSharedValue(share);
  const lifted = useSharedValue(0);
  const barWidth = useSharedValue(0);
  const placeWidth = useSharedValue(0);

  useLayoutEffect(() => {
    // Under the finger it must not lag behind.
    at.value = held ? share : withTiming(share, settling);
  }, [share, held, at]);
  useLayoutEffect(() => {
    lifted.value = withSpring(held ? 1 : 0, buttonSpring);
  }, [held, lifted]);

  const bar = useAnimatedStyle(() => ({
    top: -2 - (swell / 2) * lifted.value,
    height: 12 + swell * lifted.value,
  }));
  const read = useAnimatedStyle(() => ({ width: `${100 * at.value}%` }));
  const gripped = useAnimatedStyle(() => ({
    left: `${100 * at.value}%`,
    top: -9 - (swell / 2) * lifted.value,
    height: 26 + swell * lifted.value,
  }));
  const told = useAnimatedStyle(() => {
    const centred = at.value * barWidth.value - placeWidth.value / 2;
    const room = barWidth.value - placeWidth.value;
    return {
      opacity: lifted.value,
      transform: [
        { translateX: Math.max(0, Math.min(centred, room)) },
        { translateY: 6 * (1 - lifted.value) },
        { scale: 0.8 + 0.2 * lifted.value },
      ],
    };
  });

  return (
    <View
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={styles.slot}
      onLayout={(event) => {
        const { width } = event.nativeEvent.layout;
        barWidth.value = width;
        onWidth(width);
      }}
    >
      <Animated.View style={[styles.bar, bar]}>
        <Animated.View style={[styles.read, read]} />
        {ticks ? (
          ticks.map((tick) => (
            <View
              key={tick}
              style={[styles.tick, { left: `${100 * tick}%` }]}
            />
          ))
        ) : (
          <View style={styles.pages} />
        )}
      </Animated.View>
      {marks?.map((mark) => (
        <View key={mark} style={[styles.mark, { left: `${100 * mark}%` }]} />
      ))}
      <Animated.View style={[styles.grip, gripped]} />
      <Animated.View
        style={[styles.told, told]}
        onLayout={(event) => {
          placeWidth.value = event.nativeEvent.layout.width;
        }}
      >
        <Text style={styles.place}>{place}</Text>
      </Animated.View>
    </View>
  );
}

const sheet = (colors: Colors) =>
  StyleSheet.create({
    slot: { height: 8 },
    bar: {
      position: "absolute",
      left: 0,
      right: 0,
      borderRadius: 6,
      overflow: "hidden",
      backgroundColor: colors.border,
    },
    read: { height: "100%", backgroundColor: colors.accent },
    pages: {
      ...StyleSheet.absoluteFill,
      experimental_backgroundImage:
        "linear-gradient(90deg, rgba(0, 0, 0, 0.13) 25%, transparent 25%)",
      experimental_backgroundSize: "4px 4px",
    },
    tick: {
      position: "absolute",
      top: 0,
      bottom: 0,
      width: 2.5,
      marginLeft: -1.25,
      backgroundColor: colors.surface,
    },
    mark: {
      position: "absolute",
      top: 16,
      width: 4,
      height: 4,
      marginLeft: -2,
      borderRadius: 2,
      backgroundColor: colors.ink,
    },
    grip: {
      position: "absolute",
      width: grip,
      marginLeft: -grip / 2,
      borderRadius: grip / 2,
      backgroundColor: colors.amber,
      boxShadow: `0 0 0 3px ${colors.surface}`,
    },
    told: {
      position: "absolute",
      left: 0,
      bottom: 29,
      transformOrigin: "50% 100%",
      paddingHorizontal: 11,
      paddingVertical: 5,
      borderRadius: 10,
      backgroundColor: colors.ink,
    },
    place: {
      fontSize: 14,
      fontWeight: "600",
      color: colors.onInk,
      fontVariant: ["tabular-nums"],
    },
  });

const themedStyles = themed(sheet);
