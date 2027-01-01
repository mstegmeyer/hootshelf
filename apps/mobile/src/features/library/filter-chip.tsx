import { Pressable, StyleSheet, Text } from "react-native";
import { themed, useColors, useThemed } from "../../use-colors.ts";
import { PlatformSymbol, type SymbolName } from "../shell/symbol.tsx";

/** A chip above the Library's books, in the look of a `ChoicePill`. */
export function FilterChip({
  label,
  icon,
  count = 0,
  chosen = false,
  clears = false,
  accessibilityLabel = label,
  accessibilityValue,
  onPress,
}: {
  label: string;
  icon?: SymbolName;
  /** A number after the label, which makes the chip dark unless it is 0. */
  count?: number;
  /** Dark: what the chip names is in effect. */
  chosen?: boolean;
  /** With a cross, because pressing takes the filter away for good. */
  clears?: boolean;
  accessibilityLabel?: string;
  accessibilityValue?: string;
  onPress: () => void;
}) {
  const colors = useColors();
  const styles = useThemed(themedStyles);
  const dark = chosen || count > 0;
  const color = dark ? colors.onInk : colors.ink;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected: chosen }}
      accessibilityLabel={accessibilityLabel}
      accessibilityValue={{ text: accessibilityValue }}
      onPress={onPress}
      style={({ pressed }) => [
        styles.chip,
        dark ? styles.dark : pressed && styles.pressed,
      ]}
    >
      {icon && <PlatformSymbol name={icon} size={16} color={color} contain />}
      <Text style={[styles.label, { color }]}>{label}</Text>
      {count > 0 && <Text style={styles.count}>{count}</Text>}
      {clears && <PlatformSymbol name="xmark" size={12} color={color} />}
    </Pressable>
  );
}

const themedStyles = themed((colors) =>
  StyleSheet.create({
    chip: {
      minHeight: 44,
      paddingHorizontal: 16,
      borderWidth: 1,
      borderColor: colors.control,
      borderRadius: 22,
      backgroundColor: colors.surface,
      flexDirection: "row",
      alignItems: "center",
      gap: 7,
    },
    dark: { borderColor: colors.ink, backgroundColor: colors.ink },
    pressed: { backgroundColor: colors.ground },
    label: { fontSize: 15, fontWeight: "500" },
    count: { fontSize: 13, fontWeight: "500", color: colors.onInkMuted },
  }),
);
