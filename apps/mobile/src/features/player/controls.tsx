import { useTranslation } from "react-i18next";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { themed, useColors, useThemed } from "../../use-colors.ts";
import { PlatformSymbol, type SymbolName } from "../shell/symbol.tsx";

/** A round icon button; `badge` is a short text over the icon, for a symbol that has no number of its own. */
export function IconButton({
  symbol,
  label,
  size = 28,
  badge,
  disabled = false,
  onPress,
}: {
  symbol: SymbolName;
  label: string;
  size?: number;
  badge?: string;
  disabled?: boolean;
  onPress: () => void;
}) {
  const styles = useThemed(themedStyles);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      hitSlop={6}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        { width: size + 20, height: size + 20 },
        pressed && styles.pressed,
        disabled && styles.disabled,
      ]}
    >
      <PlatformSymbol name={symbol} size={size} />
      {badge !== undefined && (
        <View style={styles.badge} pointerEvents="none">
          <Text allowFontScaling={false} style={styles.badgeText}>
            {badge}
          </Text>
        </View>
      )}
    </Pressable>
  );
}

/** SF Symbols has a number for every length, Material only for these: Android writes the others on the arrow. */
const numberedOnAndroid = [10, 30];

/** Skips the seconds that the person chose for its direction. */
export function SkipButton({
  direction,
  seconds,
  onPress,
}: {
  direction: "back" | "forward";
  seconds: number;
  onPress: () => void;
}) {
  const { t } = useTranslation("audiobooks");
  const arrow = direction === "back" ? "gobackward" : "goforward";
  const badged =
    process.env.EXPO_OS === "android" && !numberedOnAndroid.includes(seconds);
  return (
    <IconButton
      symbol={`${arrow}.${seconds}` as SymbolName}
      label={t(`player.${direction}`, { count: seconds })}
      badge={badged ? String(seconds) : undefined}
      size={36}
      onPress={onPress}
    />
  );
}

/** A pill with a label, for the speed, the sleep timer, the chapters and the transcript. */
export function PillButton({
  label,
  symbol,
  accessibilityLabel = label,
  selected,
  disabled = false,
  onPress,
}: {
  label: string;
  symbol: SymbolName;
  accessibilityLabel?: string;
  /** For one that switches something on and off. */
  selected?: boolean;
  disabled?: boolean;
  onPress: () => void;
}) {
  const colors = useColors();
  const styles = useThemed(themedStyles);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ selected, disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.pill,
        selected && styles.pillSelected,
        pressed && styles.pressed,
        disabled && styles.disabled,
      ]}
    >
      <PlatformSymbol
        name={symbol}
        size={16}
        color={selected ? colors.onAccent : colors.accent}
      />
      <Text
        style={[styles.pillLabel, selected && styles.pillLabelSelected]}
        numberOfLines={1}
      >
        {label}
      </Text>
    </Pressable>
  );
}

const themedStyles = themed((colors) =>
  StyleSheet.create({
    button: { alignItems: "center", justifyContent: "center" },
    pressed: { opacity: 0.6 },
    disabled: { opacity: 0.4 },
    badge: {
      ...StyleSheet.absoluteFill,
      justifyContent: "center",
      alignItems: "center",
    },
    badgeText: { fontSize: 9, fontWeight: "700", color: colors.ink },
    pill: {
      flexDirection: "row",
      alignItems: "center",
      gap: 6,
      minHeight: 40,
      paddingHorizontal: 14,
      borderRadius: 20,
      backgroundColor: colors.accentTint,
    },
    pillSelected: { backgroundColor: colors.accent },
    pillLabel: { fontSize: 14, fontWeight: "600", color: colors.accent },
    pillLabelSelected: { color: colors.onAccent },
  }),
);
