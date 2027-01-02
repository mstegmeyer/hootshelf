import { Pressable, StyleSheet, Text } from "react-native";
import { corners } from "../../theme.ts";
import { themed, useColors, useThemed } from "../../use-colors.ts";
import { mainButtonHeight } from "../shell/form-controls.tsx";
import { PlatformSymbol, type SymbolName } from "../shell/symbol.tsx";

/** How far text grows where it stays on the screen while the rest scrolls. */
export const barTextScale = 2;

/**
 * A button that stays on the screen: under the list, or under the camera's
 * picture. With `iconOnly`, its label is only read out.
 */
export function BarButton({
  label,
  icon,
  iconOnly = false,
  primary = false,
  onPress,
}: {
  label: string;
  icon?: SymbolName;
  iconOnly?: boolean;
  primary?: boolean;
  onPress: () => void;
}) {
  const colors = useColors();
  const styles = useThemed(themedStyles);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        primary ? styles.primary : styles.secondary,
        pressed && (primary ? styles.primaryPressed : styles.secondaryPressed),
      ]}
    >
      {icon && (
        <PlatformSymbol
          name={icon}
          size={20}
          color={primary ? colors.onAccent : colors.ink}
        />
      )}
      {!iconOnly && (
        <Text
          maxFontSizeMultiplier={barTextScale}
          style={[styles.label, primary && styles.primaryLabel]}
        >
          {label}
        </Text>
      )}
    </Pressable>
  );
}

const themedStyles = themed((colors) =>
  StyleSheet.create({
    button: {
      minHeight: mainButtonHeight,
      paddingVertical: 6,
      paddingHorizontal: 18,
      borderRadius: corners.button,
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: 8,
    },
    primary: { backgroundColor: colors.accent },
    primaryPressed: { backgroundColor: colors.accentHover },
    secondary: {
      borderWidth: 1,
      borderColor: colors.control,
      backgroundColor: colors.surface,
    },
    secondaryPressed: { backgroundColor: colors.ground },
    label: {
      flexShrink: 1,
      textAlign: "center",
      fontSize: 16,
      fontWeight: "500",
      color: colors.ink,
    },
    primaryLabel: { fontWeight: "600", color: colors.onAccent },
  }),
);
