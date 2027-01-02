import { StyleSheet, Text, View } from "react-native";
import { themed, useThemed } from "../../use-colors.ts";
import { coverColor } from "../books/cover-place.ts";

/**
 * The first letter of a name, in a colour that stays the person's own.
 * Decorative: the name is always shown or spoken next to it.
 */
export function Avatar({
  id,
  name,
  size,
}: {
  id: string;
  name: string;
  size: number;
}) {
  const styles = useThemed(themedStyles);
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[
        styles.circle,
        {
          width: size,
          height: size,
          borderRadius: size / 2,
          backgroundColor: coverColor(id),
        },
      ]}
    >
      <Text
        allowFontScaling={false}
        style={[styles.initial, { fontSize: Math.round(size * 0.42) }]}
      >
        {name.charAt(0).toUpperCase()}
      </Text>
    </View>
  );
}

const themedStyles = themed((colors) =>
  StyleSheet.create({
    circle: { alignItems: "center", justifyContent: "center" },
    initial: { fontWeight: "600", color: colors.white },
  }),
);
