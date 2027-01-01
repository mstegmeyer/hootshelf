import { StyleSheet, View } from "react-native";

/** The four corners a code is held into. */
export function ScanFrame({ color }: { color: string }) {
  return (
    <View style={styles.frame}>
      {(["topLeft", "topRight", "bottomLeft", "bottomRight"] as const).map(
        (corner) => (
          <View
            key={corner}
            style={[styles.corner, styles[corner], { borderColor: color }]}
          />
        ),
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  frame: { width: 250, maxWidth: "100%", height: 160 },
  corner: { position: "absolute", width: 34, height: 34 },
  topLeft: {
    top: 0,
    left: 0,
    borderTopWidth: 4,
    borderLeftWidth: 4,
    borderTopLeftRadius: 22,
  },
  topRight: {
    top: 0,
    right: 0,
    borderTopWidth: 4,
    borderRightWidth: 4,
    borderTopRightRadius: 22,
  },
  bottomLeft: {
    bottom: 0,
    left: 0,
    borderBottomWidth: 4,
    borderLeftWidth: 4,
    borderBottomLeftRadius: 22,
  },
  bottomRight: {
    bottom: 0,
    right: 0,
    borderBottomWidth: 4,
    borderRightWidth: 4,
    borderBottomRightRadius: 22,
  },
});
