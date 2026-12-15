import { Pressable, StyleSheet, Text, View } from "react-native";
import { colors } from "../../theme.ts";

/**
 * A few exclusive choices side by side, as the web's segmented buttons.
 * `value` is undefined while none is chosen. `lines` lets labels too long
 * for their share of the row wrap, as the web's four Add tabs do.
 */
export function SegmentedControl<T extends string>({
  label,
  options,
  value,
  onChange,
  lines = 1,
}: {
  label: string;
  options: { value: T; label: string; disabled?: boolean }[];
  value: T | undefined;
  onChange: (value: T) => void;
  lines?: number;
}) {
  return (
    <View accessibilityLabel={label} style={styles.track}>
      {options.map((option) => {
        const selected = option.value === value;
        const disabled = option.disabled ?? false;
        return (
          <Pressable
            key={option.value}
            accessibilityRole="button"
            accessibilityState={{ selected, disabled }}
            disabled={disabled}
            onPress={() => onChange(option.value)}
            style={[styles.segment, selected && styles.selected]}
          >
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
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  track: {
    flexDirection: "row",
    gap: 2,
    padding: 3,
    borderRadius: 11,
    backgroundColor: colors.segmentTrack,
  },
  segment: {
    flex: 1,
    minHeight: 44,
    paddingHorizontal: 4,
    borderRadius: 8,
    alignItems: "center",
    justifyContent: "center",
  },
  selected: { backgroundColor: colors.surface },
  label: {
    fontSize: 13,
    lineHeight: 16,
    fontWeight: "500",
    color: colors.inkNav,
    textAlign: "center",
  },
  labelSelected: { fontWeight: "600", color: colors.ink },
  labelDisabled: { color: colors.control },
});
