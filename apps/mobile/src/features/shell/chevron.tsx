import { StyleSheet, View } from "react-native";
import { useColors } from "../../use-colors.ts";

const rotation = {
  left: "135deg",
  right: "-45deg",
  down: "45deg",
  up: "-135deg",
} as const;

/** A drawn arrowhead, since the app carries no icon set. */
export function Chevron({
  direction,
  color: givenColor,
}: {
  direction: keyof typeof rotation;
  color?: string;
}) {
  const colors = useColors();
  const color = givenColor ?? colors.inkMuted;
  return (
    <View
      style={[
        styles.chevron,
        {
          borderColor: color,
          transform: [
            // Turned, the tip reaches past its box, where a list that clips at its
            // edge cuts it off.
            { translateX: direction === "right" ? -2 : 0 },
            { rotate: rotation[direction] },
          ],
        },
      ]}
    />
  );
}

const styles = StyleSheet.create({
  chevron: {
    width: 9,
    height: 9,
    borderRightWidth: 2,
    borderBottomWidth: 2,
  },
});
