import type { ReactNode } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { themed, useColors, useThemed } from "../../use-colors.ts";
import { type Format, FormatSymbol } from "../books/format-symbol.tsx";
import { PlatformSymbol, type SymbolName } from "./symbol.tsx";

/** One choice in a list, such as a genre or a filter's value. */
export function ListRow({
  label,
  detail,
  format,
  icon,
  selected = false,
  disabled = false,
  danger = false,
  role = "radio",
  depth = 0,
  strong = false,
  muted = false,
  line = "below",
  aside,
  onPress,
}: {
  label: string;
  /** Its number of books; without one the chosen row has a check mark. */
  detail?: string;
  format?: Format;
  icon?: SymbolName;
  selected?: boolean;
  disabled?: boolean;
  /** For a "button" that takes something away. */
  danger?: boolean;
  /** "button" for a row that is not one of the choices. */
  role?: "radio" | "button";
  /** How many places it is inside of, each drawn as a guide line. */
  depth?: number;
  strong?: boolean;
  muted?: boolean;
  line?: "above" | "below" | "none";
  /** A button of its own after the row. */
  aside?: ReactNode;
  onPress: () => void;
}) {
  const colors = useColors();
  const styles = useThemed(themedStyles);
  return (
    <View style={[styles.row, line !== "none" && styles[line]]}>
      <Pressable
        accessibilityRole={role}
        accessibilityState={
          role === "radio" ? { checked: selected, disabled } : { disabled }
        }
        disabled={disabled}
        accessibilityLabel={label}
        accessibilityValue={{ text: detail }}
        onPress={onPress}
        style={({ pressed }) => [styles.main, pressed && styles.pressed]}
      >
        {Array.from({ length: depth }, (_, level) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: the guides are alike
          <View key={level} style={styles.guide} />
        ))}
        <View style={styles.content}>
          {format && (
            <FormatSymbol
              format={format}
              size={18}
              color={selected ? colors.accent : colors.ink}
            />
          )}
          {icon && (
            <PlatformSymbol
              name={icon}
              size={20}
              color={
                disabled
                  ? colors.control
                  : selected
                    ? colors.accent
                    : colors.inkMuted
              }
            />
          )}
          <Text
            style={[
              styles.label,
              strong && styles.strong,
              muted && styles.muted,
              selected && styles.selected,
              danger && styles.danger,
              disabled && styles.disabled,
            ]}
          >
            {label}
          </Text>
          {detail !== undefined ? (
            <Text style={styles.detail} numberOfLines={1}>
              {detail}
            </Text>
          ) : (
            selected && (
              <PlatformSymbol
                name="checkmark"
                size={18}
                color={colors.accent}
              />
            )
          )}
        </View>
      </Pressable>
      {aside}
    </View>
  );
}

/** Says that a list's search found nothing. */
export function NoneFound({ children }: { children: string }) {
  const styles = useThemed(themedStyles);
  return <Text style={styles.noneFound}>{children}</Text>;
}

const themedStyles = themed((colors) =>
  StyleSheet.create({
    row: { flexDirection: "row", minHeight: 48 },
    above: {
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: colors.border,
    },
    below: {
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: colors.border,
    },
    main: { flex: 1, flexDirection: "row" },
    pressed: { opacity: 0.7 },
    guide: {
      width: 17,
      marginLeft: 6,
      borderLeftWidth: 1,
      borderLeftColor: colors.border,
    },
    content: {
      flex: 1,
      flexDirection: "row",
      alignItems: "center",
      gap: 10,
      paddingVertical: 8,
    },
    label: { flexGrow: 1, flexShrink: 1, fontSize: 16, color: colors.ink },
    strong: { fontWeight: "700" },
    muted: { color: colors.inkMuted },
    selected: { fontWeight: "600", color: colors.accent },
    danger: { color: colors.danger },
    disabled: { color: colors.control },
    noneFound: { paddingVertical: 16, fontSize: 16, color: colors.inkMuted },
    detail: { flexShrink: 1, fontSize: 16, color: colors.inkMuted },
  }),
);
