import { Pressable, StyleSheet, Text, View } from "react-native";
import { themed, useThemed } from "../../use-colors.ts";

/** A rounded choice as the web's Library pills: dark when pressed. */
export function Pill({
  label,
  count,
  pressed,
  role = "button",
  onPress,
}: {
  label: string;
  count?: number;
  pressed: boolean;
  /** "radio" inside a group of choices, where one is always selected. */
  role?: "button" | "radio";
  onPress: () => void;
}) {
  const styles = useThemed(themedStyles);
  return (
    <Pressable
      accessibilityRole={role}
      accessibilityState={
        role === "radio" ? { checked: pressed } : { selected: pressed }
      }
      accessibilityLabel={count === undefined ? label : `${label}, ${count}`}
      onPress={onPress}
      style={styles.target}
    >
      {({ pressed: touched }) => (
        <View
          style={[
            styles.pill,
            pressed ? styles.on : styles.off,
            touched && !pressed && styles.touched,
          ]}
        >
          <Text style={[styles.label, pressed && styles.labelOn]}>{label}</Text>
          {count !== undefined && (
            <Text
              style={[styles.label, pressed ? styles.countOn : styles.count]}
            >
              {count}
            </Text>
          )}
        </View>
      )}
    </Pressable>
  );
}

const themedStyles = themed((colors) =>
  StyleSheet.create({
    target: { height: 44, justifyContent: "center" },
    pill: {
      height: 34,
      paddingHorizontal: 14,
      borderRadius: 17,
      borderWidth: 1,
      flexDirection: "row",
      alignItems: "center",
      gap: 6,
    },
    on: { borderColor: colors.ink, backgroundColor: colors.ink },
    off: { borderColor: colors.control, backgroundColor: colors.surface },
    touched: { backgroundColor: colors.ground },
    label: { fontSize: 14, fontWeight: "500", color: colors.ink },
    labelOn: { color: colors.onInk },
    count: { color: colors.inkMuted },
    countOn: { color: colors.onInkMuted },
  }),
);
