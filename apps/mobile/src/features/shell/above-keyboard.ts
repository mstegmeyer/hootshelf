import {
  type NativeStackNavigationProp,
  useFocusEffect,
  useNavigation,
  useRoute,
} from "expo-router";
import type { ParamListBase } from "expo-router/react-navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  type HostInstance,
  Keyboard,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  type ScrollViewInstance,
} from "react-native";
import { createWayBack } from "./way-back.ts";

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
  const [way] = useState(createWayBack);
  useEffect(() => {
    const hiding = Keyboard.addListener("keyboardWillHide", () => {
      const y = way.closes();
      if (y !== null) ref.current?.scrollTo({ y });
    });
    return () => hiding.remove();
  }, [ref, way]);
  return {
    scrollToOverflowEnabled: true,
    onScroll: ({ nativeEvent }: NativeSyntheticEvent<NativeScrollEvent>) =>
      way.scrolled(nativeEvent),
    scrollEventThrottle: 16,
    onContentSizeChange: (_width: number, height: number) =>
      way.resized(height),
    onTouchStart: () => {
      if (!Keyboard.isVisible()) way.touched();
    },
    onFocusCapture: way.focused,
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
 * How much of a view Android's keyboard covers, which is to be its bottom
 * margin: the app is drawn behind the keyboard, and nothing makes room. Once a
 * scroll view ends above it, the system itself scrolls to the field that is
 * being typed in.
 */
export function useCoveredHeight(ref: {
  current: Pick<HostInstance, "measureInWindow"> | null;
}) {
  const navigation = useNavigation<NativeStackNavigationProp<ParamListBase>>();
  const [covered, setCovered] = useState(0);
  useEffect(() => {
    if (process.env.EXPO_OS !== "android") return;
    const measure = ({ screenY }: { screenY: number }) =>
      ref.current?.measureInWindow((_x, y, _width, height) =>
        setCovered((before) => Math.max(0, y + height + before - screenY)),
      );
    const shown = Keyboard.addListener("keyboardDidShow", (keyboard) =>
      measure(keyboard.endCoordinates),
    );
    // A sheet at part of its height rises with the keyboard, which then covers
    // less of it than at first.
    const risen = navigation.addListener("sheetDetentChange", ({ data }) => {
      const keyboard = Keyboard.metrics();
      if (data.stable && keyboard) measure(keyboard);
    });
    const hidden = Keyboard.addListener("keyboardDidHide", () => setCovered(0));
    return () => {
      shown.remove();
      risen();
      hidden.remove();
    };
  }, [ref, navigation]);
  return covered;
}
