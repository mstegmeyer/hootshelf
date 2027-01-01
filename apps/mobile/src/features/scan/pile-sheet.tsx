import { StyleSheet, View } from "react-native";
import { Pile } from "./pile.tsx";

/** The scanner's pile without its camera, to add what was scanned before. */
export function PileSheet() {
  return (
    // Flattened, iOS takes the list for the sheet and gives it no height.
    <View collapsable={false} style={styles.sheet}>
      <Pile hasCamera={false} style={styles.tray} />
    </View>
  );
}

const styles = StyleSheet.create({
  sheet: { flex: 1 },
  tray: { maxHeight: "100%" },
});
