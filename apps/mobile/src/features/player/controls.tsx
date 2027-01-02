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

/**
 * Skips the seconds that the person chose for its direction. SF Symbols has a
 * number for every length, Material only for 10 and 30: Android writes them all
 * on the arrow, so that the two buttons look alike.
 */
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
  return (
    <IconButton
      symbol={`${arrow}.${seconds}` as SymbolName}
      label={t(`player.${direction}`, { count: seconds })}
      badge={process.env.EXPO_OS === "android" ? String(seconds) : undefined}
      size={38}
      onPress={onPress}
    />
  );
}

/** The large round play and pause button, filled with the text's colour. */
export function PlayButton({
  playing,
  label,
  onPress,
}: {
  playing: boolean;
  label: string;
  onPress: () => void;
}) {
  const colors = useColors();
  const styles = useThemed(themedStyles);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={({ pressed }) => [styles.play, pressed && styles.pressed]}
    >
      <PlatformSymbol
        name={playing ? "pause.fill" : "play.fill"}
        size={32}
        color={colors.onAccent}
      />
    </Pressable>
  );
}

/** A pill with a label, as for the chapters. */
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
    play: {
      width: 78,
      height: 78,
      borderRadius: 39,
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: colors.accent,
    },
    disabled: { opacity: 0.4 },
    badge: {
      ...StyleSheet.absoluteFill,
      justifyContent: "center",
      alignItems: "center",
      // The arrow's circle is centred below the middle of its icon.
      paddingTop: 4,
    },
    badgeText: {
      fontSize: 12,
      fontWeight: "700",
      includeFontPadding: false,
      color: colors.ink,
    },
    pill: {
      flexDirection: "row",
      alignItems: "center",
      gap: 6,
      minHeight: 44,
      paddingHorizontal: 14,
      borderRadius: 22,
      backgroundColor: colors.accentTint,
    },
    pillSelected: { backgroundColor: colors.accent },
    pillLabel: { fontSize: 15, fontWeight: "600", color: colors.accent },
    pillLabelSelected: { color: colors.onAccent },
  }),
);
