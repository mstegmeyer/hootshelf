import { StyleSheet, View } from "react-native";
import { colors } from "../../theme.ts";

const rotation = { left: "135deg", right: "-45deg", down: "45deg" } as const;

/** A drawn arrowhead, since the app carries no icon set. */
export function Chevron({
  direction,
  color = colors.inkMuted,
}: {
  direction: keyof typeof rotation;
  color?: string;
}) {
  return (
    <View
      style={[
        styles.chevron,
        { borderColor: color, transform: [{ rotate: rotation[direction] }] },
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
