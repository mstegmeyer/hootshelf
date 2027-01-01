import { StyleSheet, Text, View } from "react-native";
import { lightColors } from "../../theme.ts";
import { coverColor } from "../books/cover-place.ts";
import { initialOf } from "./initial.ts";

/**
 * A person's round picture: the first letter of the name, in a colour that
 * stays theirs. For a screen reader it is not there, the name stands beside it.
 */
export function Avatar({
  person,
  size,
}: {
  person: { id: string; name: string };
  size: number;
}) {
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[
        styles.avatar,
        {
          width: size,
          height: size,
          borderRadius: size / 2,
          backgroundColor: coverColor(person.id),
        },
      ]}
    >
      <Text
        // Larger it would not fit into the circle, and it is only a picture.
        allowFontScaling={false}
        style={[styles.initial, { fontSize: Math.round(size * 0.39) }]}
      >
        {initialOf(person.name)}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  avatar: { alignItems: "center", justifyContent: "center" },
  initial: { fontWeight: "600", color: lightColors.white },
});
