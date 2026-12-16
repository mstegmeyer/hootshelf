import { Pressable, StyleSheet, Text } from "react-native";
import { themed, useColors, useThemed } from "../../use-colors.ts";
import { type Format, FormatSymbol } from "../books/format-symbol.tsx";
import { Chevron } from "../shell/chevron.tsx";

/**
 * A row of the sort-and-filter sheet: a choice with its number of books
 * (`selected` given), or one that leads to a list.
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
  selected?: boolean;
  onPress: () => void;
}) {
  const colors = useColors();
  const styles = useThemed(themedStyles);
  const choice = selected !== undefined;
  return (
    <Pressable
      accessibilityRole={choice ? "radio" : "button"}
      accessibilityState={choice ? { checked: selected } : undefined}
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
      {!choice && <Chevron direction="right" />}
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
