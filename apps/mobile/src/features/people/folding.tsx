import { type ReactNode, useEffect } from "react";
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";
import { closingMs } from "../sync/held.ts";

/** Folds away what is in it once it `folds`, and the rows below move up calmly. */
export function Folding({
  folds,
  children,
}: {
  folds: boolean;
  children: ReactNode;
}) {
  const height = useSharedValue(0);
  const share = useSharedValue(1);
  useEffect(() => {
    if (!folds) return;
    share.value = withTiming(0, {
      duration: closingMs,
      easing: Easing.out(Easing.cubic),
    });
  }, [folds, share]);
  const folding = useAnimatedStyle(() =>
    share.value === 1
      ? {}
      : {
          height: height.value * share.value,
          opacity: share.value,
          overflow: "hidden",
        },
  );
  return (
    <Animated.View
      accessibilityElementsHidden={folds}
      importantForAccessibility={folds ? "no-hide-descendants" : "auto"}
      onLayout={({ nativeEvent }) => {
        if (!folds) height.value = nativeEvent.layout.height;
      }}
      style={folding}
    >
      {children}
    </Animated.View>
  );
}
