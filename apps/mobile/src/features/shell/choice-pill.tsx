import { Image } from "expo-image";
import { SymbolView } from "expo-symbols";
import { Pressable, StyleSheet, Text } from "react-native";
import { themed, useColors, useThemed } from "../../use-colors.ts";

/** A choice as a pill: dark when chosen, dashed for one that adds. */
export function ChoicePill({
  label,
  selected,
  adds = false,
  role = "button",
  onPress,
}: {
  label: string;
  selected: boolean;
  adds?: boolean;
  /** "radio" inside a group of choices, where one cannot be cleared again. */
  role?: "button" | "radio";
  onPress: () => void;
}) {
  const colors = useColors();
  const styles = useThemed(themedStyles);
  const color = selected ? colors.onInk : colors.ink;
  return (
    <Pressable
      accessibilityRole={role}
      accessibilityState={
        role === "radio" ? { checked: selected } : { selected }
      }
      accessibilityLabel={label}
      onPress={onPress}
      style={({ pressed }) => [
        styles.pill,
        adds && styles.adds,
        selected ? styles.selected : pressed && styles.pressed,
      ]}
    >
      {adds &&
        (process.env.EXPO_OS === "android" ? (
          <SymbolView name={{ android: "add" }} size={14} tintColor={color} />
        ) : (
          <Image source="sf:plus" tintColor={color} style={styles.plus} />
        ))}
      <Text style={[styles.label, { color }]}>{label}</Text>
    </Pressable>
  );
}

const themedStyles = themed((colors) =>
  StyleSheet.create({
    pill: {
      minHeight: 44,
      paddingHorizontal: 16,
      paddingVertical: 4,
      borderWidth: 1,
      borderColor: colors.control,
      borderRadius: 22,
      backgroundColor: colors.surface,
      flexDirection: "row",
      alignItems: "center",
      gap: 6,
    },
    adds: { paddingLeft: 12, borderStyle: "dashed" },
    selected: { borderColor: colors.ink, backgroundColor: colors.ink },
    pressed: { backgroundColor: colors.ground },
    plus: { width: 14, height: 14 },
    label: { flexShrink: 1, fontSize: 15, fontWeight: "500" },
  }),
);
