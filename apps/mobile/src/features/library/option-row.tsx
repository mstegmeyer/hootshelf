import { Pressable, StyleSheet, Text } from "react-native";
import { themed, useColors, useThemed } from "../../use-colors.ts";
import { type Format, FormatSymbol } from "../books/format-symbol.tsx";

/**
 * A choice in a list of the Library's chips, with its number of books.
 */
export function OptionRow({
  label,
  detail,
  depth = 0,
  format,
  selected,
  onPress,
}: {
  label: string;
  detail?: string;
  depth?: number;
  format?: Format;
  selected: boolean;
  onPress: () => void;
}) {
  const colors = useColors();
  const styles = useThemed(themedStyles);
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityState={{ checked: selected }}
      accessibilityLabel={label}
      accessibilityValue={{ text: detail }}
      onPress={onPress}
      style={({ pressed }) => [
        styles.row,
        { paddingLeft: depth * 18 },
        pressed && styles.pressed,
      ]}
    >
      {format && (
        <FormatSymbol
          format={format}
          size={18}
          color={selected ? colors.accent : colors.ink}
        />
      )}
      <Text style={[styles.label, selected && styles.selected]}>{label}</Text>
      {detail !== undefined && (
        <Text style={styles.detail} numberOfLines={1}>
          {detail}
        </Text>
      )}
    </Pressable>
  );
}

const themedStyles = themed((colors) =>
  StyleSheet.create({
    row: {
      flexDirection: "row",
      alignItems: "center",
      gap: 10,
      minHeight: 48,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: colors.border,
    },
    pressed: { opacity: 0.7 },
    label: { flexGrow: 1, flexShrink: 1, fontSize: 16, color: colors.ink },
    selected: { fontWeight: "600", color: colors.accent },
    detail: { flexShrink: 1, fontSize: 16, color: colors.inkMuted },
  }),
);
