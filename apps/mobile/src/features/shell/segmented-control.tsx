import { Pressable, StyleSheet, Text, View } from "react-native";
import { themed, useColors, useThemed } from "../../use-colors.ts";
import { PlatformSymbol, type SymbolName } from "./symbol.tsx";

/**
 * A few exclusive choices side by side, as the web's segmented buttons.
 * `value` is undefined while none is chosen. `lines` lets labels too long
 * for their share of the row wrap, as the web's four Add tabs do. An option
 * with an `icon` shows its label only while chosen, and is then wider.
 */
export function SegmentedControl<T extends string>({
  label,
  options,
  value,
  onChange,
  lines = 1,
}: {
  label: string;
  options: {
    value: T;
    label: string;
    icon?: SymbolName;
    disabled?: boolean;
  }[];
  value: T | undefined;
  onChange: (value: T) => void;
  lines?: number;
}) {
  const colors = useColors();
  const styles = useThemed(themedStyles);
  return (
    <View accessibilityLabel={label} style={styles.track}>
      {options.map((option) => {
        const selected = option.value === value;
        const disabled = option.disabled ?? false;
        return (
          <Pressable
            key={option.value}
            accessibilityRole="button"
            accessibilityLabel={option.label}
            accessibilityState={{ selected, disabled }}
            disabled={disabled}
            onPress={() => onChange(option.value)}
            style={[
              styles.segment,
              selected && styles.selected,
              option.icon !== undefined && selected && styles.spelledOut,
            ]}
          >
            {option.icon && (
              <PlatformSymbol
                name={option.icon}
                size={18}
                color={
                  disabled
                    ? colors.control
                    : selected
                      ? colors.ink
                      : colors.inkNav
                }
                contain
              />
            )}
            {(option.icon === undefined || selected) && (
              <Text
                numberOfLines={lines}
                adjustsFontSizeToFit
                minimumFontScale={0.8}
                style={[
                  styles.label,
                  selected && styles.labelSelected,
                  disabled && styles.labelDisabled,
                ]}
              >
                {option.label}
              </Text>
            )}
          </Pressable>
        );
      })}
    </View>
  );
}

const themedStyles = themed((colors) =>
  StyleSheet.create({
    track: {
      flexDirection: "row",
      gap: 2,
      padding: 3,
      borderRadius: 11,
      backgroundColor: colors.segmentTrack,
    },
    segment: {
      flex: 1,
      flexDirection: "row",
      gap: 6,
      minHeight: 44,
      paddingHorizontal: 4,
      borderRadius: 8,
      alignItems: "center",
      justifyContent: "center",
    },
    selected: { backgroundColor: colors.surface },
    spelledOut: { flex: 3 },
    label: {
      flexShrink: 1,
      fontSize: 13,
      lineHeight: 16,
      fontWeight: "500",
      color: colors.inkNav,
      textAlign: "center",
    },
    labelSelected: { fontWeight: "600", color: colors.ink },
    labelDisabled: { color: colors.control },
  }),
);
