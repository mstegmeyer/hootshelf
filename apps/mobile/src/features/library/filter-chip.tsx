import { Pressable, StyleSheet, Text, View } from "react-native";
import { themed, useColors, useThemed } from "../../use-colors.ts";
import { Chevron } from "../shell/chevron.tsx";
import { PlatformSymbol } from "../shell/symbol.tsx";

/** A Library filter, as the web's chip at phone width: dark when set. */
export function FilterChip({
  label,
  chosen,
  accessibilityLabel = label,
  onPress,
}: {
  label: string;
  /** Set: pressing clears the choice rather than opening the list. */
  chosen: boolean;
  accessibilityLabel?: string;
  onPress: () => void;
}) {
  const colors = useColors();
  const styles = useThemed(themedStyles);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected: chosen }}
      accessibilityLabel={accessibilityLabel}
      onPress={onPress}
      style={styles.target}
    >
      {({ pressed }) => (
        <View
          style={[
            styles.chip,
            chosen ? styles.on : styles.off,
            pressed && !chosen && styles.pressed,
          ]}
        >
          <Text style={[styles.label, chosen && styles.labelOn]}>{label}</Text>
          {chosen ? (
            <PlatformSymbol name="xmark" size={11} color={colors.onInk} />
          ) : (
            <View style={styles.arrow}>
              <Chevron direction="down" />
            </View>
          )}
        </View>
      )}
    </Pressable>
  );
}

const themedStyles = themed((colors) =>
  StyleSheet.create({
    target: { minHeight: 44, justifyContent: "center" },
    chip: {
      minHeight: 34,
      paddingHorizontal: 12,
      borderRadius: 17,
      borderWidth: 1,
      flexDirection: "row",
      alignItems: "center",
      gap: 6,
    },
    on: { borderColor: colors.ink, backgroundColor: colors.ink },
    off: { borderColor: colors.control, backgroundColor: colors.surface },
    pressed: { backgroundColor: colors.ground },
    label: { fontSize: 14, fontWeight: "500", color: colors.ink },
    labelOn: { color: colors.onInk },
    // The arrowhead is a turned square: smaller, and up to sit on the line.
    arrow: { transform: [{ translateY: -2 }, { scale: 0.75 }] },
  }),
);
