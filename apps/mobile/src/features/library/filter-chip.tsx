import { Pressable, StyleSheet, Text, View } from "react-native";
import { themed, useColors, useThemed } from "../../use-colors.ts";
import { Chevron } from "../shell/chevron.tsx";
import { PlatformSymbol, type SymbolName } from "../shell/symbol.tsx";

/** A chip above the Library's books, as the web's at phone width. */
export function FilterChip({
  label,
  icon,
  chosen = false,
  trailing,
  accessibilityLabel = label,
  accessibilityValue,
  onPress,
}: {
  label?: string;
  icon?: SymbolName;
  /** Dark: what the chip names is in effect. */
  chosen?: boolean;
  /** Whether pressing opens a list or clears the choice; else neither sign. */
  trailing?: "list" | "clear";
  accessibilityLabel?: string;
  accessibilityValue?: string;
  onPress: () => void;
}) {
  const colors = useColors();
  const styles = useThemed(themedStyles);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected: chosen }}
      accessibilityLabel={accessibilityLabel}
      accessibilityValue={{ text: accessibilityValue }}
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
          {icon && (
            <PlatformSymbol
              name={icon}
              size={15}
              color={chosen ? colors.onInk : colors.ink}
              contain
            />
          )}
          {label && (
            <Text style={[styles.label, chosen && styles.labelOn]}>
              {label}
            </Text>
          )}
          {trailing === "clear" && (
            <PlatformSymbol name="xmark" size={11} color={colors.onInk} />
          )}
          {trailing === "list" && (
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
