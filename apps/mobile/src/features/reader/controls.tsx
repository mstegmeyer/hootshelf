import { Image } from "expo-image";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { fonts } from "../../theme.ts";
import type { Palette } from "./palette.ts";

/** A round 44 pt button on glass: an SF Symbol or a short text. */
export function ReaderButton({
  label,
  palette,
  onPress,
  symbol,
  text,
}: {
  label: string;
  palette: Palette;
  onPress(): void;
  symbol?: string;
  text?: string;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={({ pressed }) => [styles.button, pressed && styles.pressed]}
    >
      {symbol ? (
        <Image
          source={`sf:${symbol}`}
          tintColor={palette.ink}
          style={styles.symbol}
        />
      ) : (
        <Text style={[styles.text, { color: palette.ink }]}>{text}</Text>
      )}
    </Pressable>
  );
}

export function TopBar({
  title,
  palette,
  onClose,
  children,
}: {
  title: string;
  palette: Palette;
  onClose(): void;
  children?: ReactNode;
}) {
  const { t } = useTranslation("reader");
  const insets = useSafeAreaInsets();
  const glass = {
    backgroundColor: palette.glass,
    borderColor: palette.line,
  };
  return (
    <View
      style={[styles.bar, { top: insets.top + 8 }]}
      pointerEvents="box-none"
    >
      <View style={[styles.round, glass]}>
        <ReaderButton
          label={t("close")}
          palette={palette}
          symbol="chevron.backward"
          onPress={onClose}
        />
      </View>
      <Text
        numberOfLines={1}
        style={[styles.title, { color: palette.ink }]}
        pointerEvents="none"
      >
        {title}
      </Text>
      {children ? (
        <View style={[styles.capsule, glass]}>{children}</View>
      ) : (
        <View style={styles.spacer} />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    position: "absolute",
    left: 16,
    right: 16,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  round: {
    width: 44,
    height: 44,
    borderRadius: 22,
    borderWidth: StyleSheet.hairlineWidth,
  },
  capsule: {
    height: 44,
    minWidth: 44,
    borderRadius: 22,
    borderWidth: StyleSheet.hairlineWidth,
    flexDirection: "row",
    alignItems: "center",
  },
  spacer: { width: 44 },
  title: {
    flex: 1,
    textAlign: "center",
    fontFamily: fonts.title,
    fontSize: 15,
  },
  button: {
    width: 44,
    height: 44,
    alignItems: "center",
    justifyContent: "center",
  },
  pressed: { opacity: 0.5 },
  symbol: { width: 20, height: 20 },
  text: { fontSize: 17, fontWeight: "600" },
});
