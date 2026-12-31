import { useEffect, useRef, useState } from "react";
import {
  Keyboard,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  type ScrollViewInstance,
} from "react-native";

/** The props with which a page's scroll view keeps its text fields above the keyboard. */
export function useAboveKeyboard() {
  // Whenever the keyboard's frame changes, which iOS also reports as the app
  // comes back to the front, automaticallyAdjustKeyboardInsets scrolls to at
  // least 0, which is under the title bar. Not limited while the page is above
  // that; further down, the limit takes it back to its end as the keyboard
  // closes.
  const [aboveZero, setAboveZero] = useState(true);
  const ref = useRef<ScrollViewInstance>(null);
  const covered = useCoveredHeight(ref);
  return {
    ref,
    style: { marginBottom: covered },
    automaticallyAdjustKeyboardInsets: true,
    scrollToOverflowEnabled: aboveZero,
    onScroll: (event: NativeSyntheticEvent<NativeScrollEvent>) =>
      setAboveZero(event.nativeEvent.contentOffset.y < 0),
    scrollEventThrottle: 16,
    keyboardDismissMode: "interactive",
  } as const;
}

/**
 * How much of the scroll view Android's keyboard covers: the app is drawn
 * behind it, and nothing makes room. Once the view ends above the keyboard,
 * the system itself scrolls to the field that is being typed in.
 */
function useCoveredHeight(ref: { current: ScrollViewInstance | null }) {
  const [covered, setCovered] = useState(0);
  useEffect(() => {
    if (process.env.EXPO_OS !== "android") return;
    const shown = Keyboard.addListener("keyboardDidShow", (keyboard) => {
      const { screenY } = keyboard.endCoordinates;
      ref.current?.measureInWindow((_x, y, _width, height) =>
        setCovered((before) => Math.max(0, y + height + before - screenY)),
      );
    });
    const hidden = Keyboard.addListener("keyboardDidHide", () => setCovered(0));
    return () => {
      shown.remove();
      hidden.remove();
    };
  }, [ref]);
  return covered;
}
