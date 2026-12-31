import { createContext, useContext } from "react";
import { useWindowDimensions } from "react-native";

const PaneWidth = createContext<number | undefined>(undefined);

/** Tells the screens inside it how wide their part of the window is. */
export const PaneWidthProvider = PaneWidth.Provider;

const Beside = createContext(false);

/** Tells the screens inside it whether another one shows beside them. */
export const BesideProvider = Beside.Provider;

export const useIsBeside = () => useContext(Beside);

/**
 * The width a screen has to lay itself out in: its pane's, or the window's
 * where it is not inside a pane.
 */
export function usePaneWidth(): number {
  const windowWidth = useWindowDimensions().width;
  return useContext(PaneWidth) ?? windowWidth;
}
