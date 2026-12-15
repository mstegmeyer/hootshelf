import { useEffect, useState } from "react";
import { AppState } from "react-native";
import {
  type ReaderSettings,
  readerSettings,
} from "../../data/reader-settings.ts";
import { useLocalData } from "../../use-local-data.ts";
import { type Palette, palettes } from "../shell/palette.ts";
import { deviceAppearance } from "./reader-support";

// The device's last answer, so that each new reader screen and sheet starts
// from it instead of flashing light while it asks again.
let lastAppearance: "light" | "dark" = "light";

/** The settings, the theme they resolve to ("auto" follows the device) and its palette. */
export function useReaderLook(): {
  settings: ReaderSettings;
  theme: "light" | "sepia" | "dark";
  palette: Palette;
} {
  const settings = useLocalData(readerSettings);
  const [device, setDevice] = useState(lastAppearance);
  const follows = settings.theme === "auto";

  useEffect(() => {
    if (!follows) return;
    let current = true;
    const ask = () => {
      deviceAppearance()
        .then((appearance) => {
          lastAppearance = appearance;
          if (current) setDevice(appearance);
        })
        .catch(() => {});
    };
    ask();
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "active") ask();
    });
    // Android's quick settings switch dark mode without the app leaving the
    // front; it only loses focus ("focus" never fires on iOS).
    const focus = AppState.addEventListener("focus", ask);
    return () => {
      current = false;
      subscription.remove();
      focus.remove();
    };
  }, [follows]);

  const theme = settings.theme === "auto" ? device : settings.theme;
  return { settings, theme, palette: palettes[theme] };
}
