import { Image } from "expo-image";
import { SymbolView } from "expo-symbols";
import { Pressable, StyleSheet } from "react-native";
import { useColors } from "../../use-colors.ts";

/** The "…" button of a card or row; its action sheet comes from `onPress`. */
export function MoreButton({
  label,
  disabled = false,
  color,
  onPress,
}: {
  label: string;
  disabled?: boolean;
  /** For a ground that is not the app's. */
  color?: string;
  onPress: () => void;
}) {
  const colors = useColors();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        (pressed || disabled) && styles.pressed,
      ]}
    >
      {process.env.EXPO_OS === "android" ? (
        <SymbolView
          name={{ android: "more_horiz" }}
          size={24}
          tintColor={color ?? colors.inkMuted}
        />
      ) : (
        <Image
          source="sf:ellipsis"
          tintColor={color ?? colors.inkMuted}
          style={styles.icon}
        />
      )}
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
