import { useColorScheme } from "react-native";
import { type Colors, darkColors, lightColors } from "./theme.ts";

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
