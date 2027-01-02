import { actionTimes } from "@hootshelf/core";
import { useEffect } from "react";
import { StyleSheet, View } from "react-native";
import Animated, {
  cancelAnimation,
  Easing,
  ReduceMotion,
  type SharedValue,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
  ZoomIn,
} from "react-native-reanimated";
import { PlatformSymbol } from "./symbol.tsx";

/** As wide as the symbol whose place it takes in a button. */
export const ringSize = 18;
/** How much of the circle turns while something is under way. */
const turningShare = 0.32;
const closing = { duration: 520, easing: Easing.out(Easing.cubic) };
const checkIn = ZoomIn.duration(closing.duration)
  .easing(closing.easing)
  .delay(80);
// Both say something that no word says, so they go on with "Reduce motion".
const steady = { easing: Easing.linear, reduceMotion: ReduceMotion.Never };

/**
 * How an action goes: a part of a circle that turns while it is under way, a
 * circle that closes around a check mark when it is done, and one that runs
 * out within `ms` while it can be undone.
 */
export function Ring({
  phase,
  ms = actionTimes.undo,
  color,
}: {
  phase: "working" | "done" | "undo";
  ms?: number;
  color: string;
}) {
  const degrees = useSharedValue(0);
  const share = useSharedValue(phase === "undo" ? 1 : turningShare);
  const turned = useAnimatedStyle(() => ({
    transform: [{ rotate: `${degrees.value}deg` }],
  }));

  useEffect(() => {
    if (phase === "done") {
      share.value = withTiming(1, closing);
      return;
    }
    if (phase === "undo") {
      share.value = 1;
      share.value = withTiming(0, { ...steady, duration: ms });
      return;
    }
    share.value = turningShare;
    degrees.value = withRepeat(
      withTiming(360, { ...steady, duration: 900 }),
      -1,
      false,
      undefined,
      ReduceMotion.Never,
    );
    return () => {
      cancelAnimation(degrees);
      degrees.value = 0;
    };
  }, [phase, ms, share, degrees]);

  return (
    <View style={styles.ring}>
      <Animated.View style={[StyleSheet.absoluteFill, turned]}>
        <Arc share={share} color={color} />
      </Animated.View>
      {phase === "done" && (
        <Animated.View entering={checkIn}>
          <PlatformSymbol name="checkmark" size={10} color={color} />
        </Animated.View>
      )}
    </View>
  );
}

/**
 * A circle's line, clockwise from the top as far as `share` (0 to 1). The app
 * has no library for vector drawings, so each side of the circle is a window
 * into which half a circle turns, first the right one, then the left.
 */
function Arc({ share, color }: { share: SharedValue<number>; color: string }) {
  // Two neighbouring borders are half a circle that begins an eighth before the top.
  const half = { borderTopColor: color, borderRightColor: color };
  // A half that is turned away ends right at the edge of its window, where
  // Android lets its ends shine through.
  const right = useAnimatedStyle(() => ({
    opacity: share.value > 0 ? 1 : 0,
    transform: [{ rotate: `${225 + 360 * Math.min(share.value, 0.5)}deg` }],
  }));
  const left = useAnimatedStyle(() => ({
    opacity: share.value > 0.5 ? 1 : 0,
    transform: [{ rotate: `${45 + 360 * Math.max(share.value - 0.5, 0)}deg` }],
  }));
  return (
    <>
      <View style={[styles.window, styles.rightWindow]}>
        <Animated.View style={[styles.circle, styles.inRight, half, right]} />
      </View>
      <View style={styles.window}>
        <Animated.View style={[styles.circle, half, left]} />
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  ring: {
    width: ringSize,
    height: ringSize,
    alignItems: "center",
    justifyContent: "center",
  },
  window: {
    position: "absolute",
    top: 0,
    left: 0,
    width: ringSize / 2,
    height: ringSize,
    overflow: "hidden",
  },
  rightWindow: { left: ringSize / 2 },
  circle: {
    position: "absolute",
    top: 0,
    left: 0,
    width: ringSize,
    height: ringSize,
    borderWidth: 2,
    borderColor: "transparent",
    borderRadius: ringSize / 2,
  },
  inRight: { left: -ringSize / 2 },
});
