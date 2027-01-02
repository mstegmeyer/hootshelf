import { View } from "react-native";
import { Pile } from "./pile.tsx";

/** The scanner's pile without its camera, to add what was scanned before. */
export function PileSheet() {
  return (
    // Flattened, iOS takes the list for the sheet and gives it no height.
    <View collapsable={false}>
      <Pile hasCamera={false} inSheet />
    </View>
  );
}
