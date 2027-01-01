import { createContext, useContext } from "react";
import type { ColorValue } from "react-native";
import { corners } from "../../theme.ts";
import { useColors } from "../../use-colors.ts";

/** The screen's own background, as its `contentStyle` says. */
export const ScreenGround = createContext<ColorValue | undefined>(undefined);

/** The fill that sets a card off from the screen it stands on. */
export function useCardColor() {
  const colors = useColors();
  return useContext(ScreenGround) === colors.ground
    ? colors.surface
    : colors.raised;
}

/** The look of a card, which has no border. */
export function useCard() {
  return { borderRadius: corners.card, backgroundColor: useCardColor() };
}
