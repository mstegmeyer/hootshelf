import { createContext, useContext } from "react";
import {
  Appearance,
  AppState,
  DeviceEventEmitter,
  type TurboModule,
  TurboModuleRegistry,
  useColorScheme,
} from "react-native";
import { type Colors, darkColors, lightColors } from "./theme.ts";

type NativeAppearance = TurboModule & { getColorScheme(): "light" | "dark" };

/**
 * Android tells React Native of a change between light and dark through the
 * app's activity. While "Back" has ended that, nobody hears of it, and
 * `Appearance` keeps the old answer. So this asks the native side itself and
 * passes a missed change on with the event that should have come.
 */
function catchMissedChange() {
  const colorScheme =
    TurboModuleRegistry.get<NativeAppearance>("Appearance")?.getColorScheme();
  if (colorScheme && colorScheme !== Appearance.getColorScheme()) {
    DeviceEventEmitter.emit("appearanceChanged", { colorScheme });
  }
}

// Not on iOS, which misses none and, for its pictures of the app in the
// background, switches to the other appearance and back.
if (process.env.EXPO_OS === "android") {
  AppState.addEventListener("change", (state) => {
    if (state === "active") catchMissedChange();
  });
  // The quick settings only take the focus. After a missed change, the native
  // side may hold back the next one as already told.
  AppState.addEventListener("focus", catchMissedChange);
}

/** Whether the device shows its dark appearance, which the app follows. */
export function useIsDark(): boolean {
  return useColorScheme() === "dark";
}

/** Colours for a part of the app that has its own in either appearance, as the player's room. */
export const OwnColors = createContext<Colors | null>(null);

/** The colour tokens for the device's appearance, or those of the room. */
export function useColors(): Colors {
  const own = useContext(OwnColors);
  const isDark = useIsDark();
  return own ?? (isDark ? darkColors : lightColors);
}

/** Something built once for each appearance; `useThemed` picks one. */
export type Themed<T> = {
  light: T;
  dark: T;
  /** Builds it for other colours, once for each. */
  of?(colors: Colors): T;
};

/** Builds styles (or options) that use the colour tokens, for both appearances. */
export function themed<T>(build: (colors: Colors) => T) {
  const built = new WeakMap<Colors, T>();
  return {
    light: build(lightColors),
    dark: build(darkColors),
    of(colors: Colors): T {
      let own = built.get(colors);
      if (own === undefined) {
        own = build(colors);
        built.set(colors, own);
      }
      return own;
    },
  };
}

/** The variant of `themed` styles for the device's appearance, or for the room. */
export function useThemed<T>(styles: Themed<T>): T {
  const own = useContext(OwnColors);
  const isDark = useIsDark();
  // A room is dark whatever the appearance, for what only has those two.
  if (own) return styles.of?.(own) ?? styles.dark;
  return isDark ? styles.dark : styles.light;
}
