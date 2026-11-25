import { Image } from "expo-image";
import { Pressable, StyleSheet } from "react-native";
import { colors } from "../../theme.ts";

/** The "…" button of a card or row; its action sheet comes from `onPress`. */
export function MoreButton({
  label,
  onPress,
}: {
  label: string;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={({ pressed }) => [styles.button, pressed && styles.pressed]}
    >
      <Image
        source="sf:ellipsis"
        tintColor={colors.inkMuted}
        style={styles.icon}
      />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    width: 44,
    height: 44,
    alignItems: "center",
    justifyContent: "center",
  },
  pressed: { opacity: 0.5 },
  icon: { width: 20, height: 20 },
});
