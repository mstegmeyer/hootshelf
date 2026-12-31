import { useFocusEffect, useNavigation, useRoute } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  Keyboard,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  type ScrollViewInstance,
} from "react-native";

/** The props with which a page's scroll view keeps its text fields above the keyboard. */
export function useAboveKeyboard() {
  const ref = useRef<ScrollViewInstance>(null);
  const covered = useCoveredHeight(ref);
  return {
    ref,
    style: { marginBottom: covered },
    automaticallyAdjustKeyboardInsets: useOnceKeyboardCloses(useIsShown()),
    ...useWayBack(ref),
    // A button works with the first tap, also while something is typed.
    keyboardShouldPersistTaps: "handled",
    keyboardDismissMode: "interactive",
  } as const;
}

/**
 * Takes the page back to its end on iOS when a keyboard for one of its own
 * fields closes, below which it could be scrolled until then. React Native
 * would do so with every keyboard, a sheet's too, whenever its frame changes,
 * and does not know the title bar and the tab bar: a page at its top or its
 * end would move under them. `scrollToOverflowEnabled` keeps it from that.
 */
function useWayBack(ref: { current: ScrollViewInstance | null }) {
  const at = useRef({ y: 0, end: 0 });
  /** Where the page was touched last without a keyboard, perhaps at its end. */
  const touchedAt = useRef(0);
  const isTypedIn = useRef(false);
  useEffect(() => {
    const hiding = Keyboard.addListener("keyboardWillHide", () => {
      const end = Math.max(0, at.current.end, touchedAt.current);
      if (isTypedIn.current && at.current.y > end) {
        ref.current?.scrollTo({ y: end });
      }
      isTypedIn.current = false;
    });
    return () => hiding.remove();
  }, [ref]);
  return {
    scrollToOverflowEnabled: true,
    onScroll: ({ nativeEvent }: NativeSyntheticEvent<NativeScrollEvent>) => {
      const { contentOffset, contentSize, layoutMeasurement } = nativeEvent;
      at.current = {
        y: contentOffset.y,
        end: contentSize.height - layoutMeasurement.height,
      };
    },
    scrollEventThrottle: 16,
    onTouchStart: () => {
      if (!Keyboard.isVisible()) touchedAt.current = at.current.y;
    },
    onFocusCapture: () => {
      isTypedIn.current = true;
    },
  };
}

/**
 * Whether the page is the one its tab shows, perhaps under a sheet. React
 * Native also scrolls the pages behind it while a number pad with a "Done" bar
 * is open, and not always back to where they were.
 */
function useIsShown() {
  const navigation = useNavigation();
  const { key } = useRoute();
  const [isShown, setIsShown] = useState(true);
  useFocusEffect(
    useCallback(() => {
      setIsShown(true);
      return () => {
        const pages = navigation.getState();
        const tabs = navigation.getParent()?.getState();
        // A page over the tabs, with nothing behind it that types numbers.
        if (!pages || !tabs) return;
        setIsShown(
          pages.routes[pages.index]?.key === key &&
            tabs.routes[tabs.index]?.state?.key === pages.key,
        );
      };
    }, [navigation, key]),
  );
  return isShown;
}

/** Follows `wanted` only while no keyboard is up: a page that made room for one has to see it close. */
function useOnceKeyboardCloses(wanted: boolean) {
  const [value, setValue] = useState(wanted);
  useEffect(() => {
    if (!Keyboard.isVisible()) {
      setValue(wanted);
      return;
    }
    const hidden = Keyboard.addListener("keyboardDidHide", () =>
      setValue(wanted),
    );
    return () => hidden.remove();
  }, [wanted]);
  return value;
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
