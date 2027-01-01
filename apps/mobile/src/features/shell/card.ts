import { createContext, useContext } from "react";
import type { ColorValue } from "react-native";
import { corners } from "../../theme.ts";
import { useColors } from "../../use-colors.ts";

/** What a card stands on: the screen's `contentStyle`, or the card around it. */
export const ScreenGround = createContext<ColorValue | undefined>(undefined);

/** The fill that sets a card off from what it stands on. */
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
