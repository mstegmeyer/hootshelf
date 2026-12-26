import { Pressable, StyleSheet, Text, View } from "react-native";
import { themed, useThemed } from "../../use-colors.ts";
import { Chevron } from "./chevron.tsx";

/**
 * A form's row for a value chosen elsewhere: the label over the value, with
 * an optional second line.
 */
export function PickerRow({
  label,
  value,
  detail,
  onPress,
}: {
  label: string;
  value: string;
  detail?: string;
  onPress: () => void;
}) {
  const styles = useThemed(themedStyles);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityValue={{ text: detail ? `${value}, ${detail}` : value }}
      onPress={onPress}
      style={({ pressed }) => [styles.row, pressed && styles.pressed]}
    >
      <View style={styles.text}>
        <Text style={styles.label}>{label}</Text>
        <Text style={styles.value} numberOfLines={1}>
          {value}
        </Text>
        {detail && <Text style={styles.detail}>{detail}</Text>}
      </View>
      <Chevron direction="right" />
    </Pressable>
  );
}

const themedStyles = themed((colors) =>
  StyleSheet.create({
    row: {
      flexDirection: "row",
      alignItems: "center",
      gap: 12,
      minHeight: 56,
      paddingHorizontal: 14,
      paddingVertical: 8,
      borderRadius: 12,
      backgroundColor: colors.sidebar,
    },
    pressed: { backgroundColor: colors.border },
    text: { flex: 1 },
    label: { fontSize: 12, lineHeight: 16, color: colors.inkMuted },
    value: {
      fontSize: 15,
      lineHeight: 20,
      fontWeight: "600",
      color: colors.ink,
    },
    detail: { fontSize: 13, lineHeight: 18, color: colors.inkMuted },
  }),
);
