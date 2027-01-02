import { useEffect, useState } from "react";
import { Keyboard, useWindowDimensions } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { coveredOfCard } from "./layout.ts";
import { useCardHeight } from "./side-space.tsx";

/** How far the keyboard reaches from the lower edge of the window or the sheet; 0 without one. */
export function useKeyboardTop() {
  const { bottom } = useSafeAreaInsets();
  const card = useCardHeight();
  const window = useWindowDimensions().height;
  const [height, setHeight] = useState(() => Keyboard.metrics()?.height ?? 0);
  useEffect(() => {
    // Android tells only afterwards.
    const isIos = process.env.EXPO_OS === "ios";
    const shown = Keyboard.addListener(
      isIos ? "keyboardWillShow" : "keyboardDidShow",
      (event) => setHeight(event.endCoordinates.height),
    );
    const hidden = Keyboard.addListener(
      isIos ? "keyboardWillHide" : "keyboardDidHide",
      () => setHeight(0),
    );
    return () => {
      shown.remove();
      hidden.remove();
    };
  }, []);
  if (card > 0) return coveredOfCard(card, height, window);
  // Android's keyboard height stops above the navigation bar.
  return height > 0 && process.env.EXPO_OS === "android"
    ? height + bottom
    : height;
}
