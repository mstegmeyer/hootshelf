import { Pressable, StyleSheet } from "react-native";
import { useColors } from "../../use-colors.ts";
import { PlatformSymbol } from "../shell/symbol.tsx";

/** The pencil at the end of a line of the Reading card. */
export function EditButton({
  label,
  disabled = false,
  onPress,
  color,
}: {
  label: string;
  disabled?: boolean;
  onPress: () => void;
  /** Where the accent colour does not show. */
  color?: string;
}) {
  const colors = useColors();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [styles.edit, pressed && styles.pressed]}
    >
      <PlatformSymbol
        name="pencil"
        size={20}
        color={disabled ? colors.control : (color ?? colors.accent)}
      />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  edit: {
    width: 44,
    height: 44,
    // The pencil, not its touch area, lines up with the card's edge.
    marginRight: -12,
    alignItems: "center",
    justifyContent: "center",
  },
  pressed: { opacity: 0.5 },
});
