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

/** The colour tokens for the device's appearance. */
export function useColors(): Colors {
  return useIsDark() ? darkColors : lightColors;
}

/** Something built once for each appearance; `useThemed` picks one. */
export type Themed<T> = { light: T; dark: T };

/** Builds styles (or options) that use the colour tokens, for both appearances. */
export function themed<T>(build: (colors: Colors) => T): Themed<T> {
  return { light: build(lightColors), dark: build(darkColors) };
}

/** The variant of `themed` styles for the device's appearance. */
export function useThemed<T>(styles: Themed<T>): T {
  return useIsDark() ? styles.dark : styles.light;
}
