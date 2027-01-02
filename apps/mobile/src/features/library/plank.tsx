import { StyleSheet, View } from "react-native";
import { themed, useThemed } from "../../use-colors.ts";

export const plankHeight = 10;

/** The board that books stand on, from edge to edge. */
export function Plank() {
  return <View style={useThemed(themedStyles).plank} />;
}

const themedStyles = themed((colors) =>
  StyleSheet.create({
    plank: {
      height: plankHeight,
      experimental_backgroundImage: `linear-gradient(to bottom, ${colors.plank}, ${colors.plankShade})`,
    },
  }),
);
