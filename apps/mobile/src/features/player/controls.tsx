import { Image } from "expo-image";
import { type AndroidSymbol, SymbolView } from "expo-symbols";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { colors } from "../../theme.ts";

const androidSymbols: Record<string, AndroidSymbol> = {
  "play.fill": "play_arrow",
  "pause.fill": "pause",
  "gobackward.15": "replay",
  "goforward.30": "forward_30",
  "list.bullet": "toc",
  "moon.zzz": "bedtime",
  speedometer: "speed",
  minus: "remove",
  plus: "add",
  xmark: "close",
};

/** An SF Symbol on iOS, the matching Material symbol on Android. */
function PlayerSymbol({
  name,
  size,
  color = colors.ink,
}: {
  name: keyof typeof androidSymbols;
  size: number;
  color?: string;
}) {
  const symbol = androidSymbols[name];
  if (process.env.EXPO_OS === "android") {
    return symbol ? (
      <SymbolView name={{ android: symbol }} size={size} tintColor={color} />
    ) : null;
  }
  return (
    <Image
      source={`sf:${name}`}
      tintColor={color}
      style={{ width: size, height: size }}
    />
  );
}

/** A round icon button; `badge` is a short text over the icon, for a symbol that has no number of its own. */
export function IconButton({
  symbol,
  label,
  size = 28,
  badge,
  disabled = false,
  onPress,
}: {
  symbol: keyof typeof androidSymbols;
  label: string;
  size?: number;
  badge?: string;
  disabled?: boolean;
  onPress: () => void;
}) {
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
      <PlayerSymbol name={symbol} size={size} />
      {badge !== undefined && (
        <View style={styles.badge} pointerEvents="none">
          <Text style={styles.badgeText}>{badge}</Text>
        </View>
      )}
    </Pressable>
  );
}

/** The seek buttons' symbols carry their seconds on iOS; Material's skip back has none, so Android draws them on it. */
export const skipBackBadge =
  process.env.EXPO_OS === "android" ? "15" : undefined;

/** A pill with a label, for the speed and sleep timer menus. */
export function PillButton({
  label,
  symbol,
  accessibilityLabel,
  onPress,
}: {
  label: string;
  symbol: keyof typeof androidSymbols;
  accessibilityLabel: string;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      onPress={onPress}
      style={({ pressed }) => [styles.pill, pressed && styles.pressed]}
    >
      <PlayerSymbol name={symbol} size={16} color={colors.accent} />
      <Text style={styles.pillLabel} numberOfLines={1}>
        {label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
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
  pillLabel: { fontSize: 14, fontWeight: "600", color: colors.accent },
});
