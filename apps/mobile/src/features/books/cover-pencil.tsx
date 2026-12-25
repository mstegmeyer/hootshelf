import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Pressable, StyleSheet, View } from "react-native";
import { lightColors } from "../../theme.ts";
import { PlatformSymbol } from "../shell/symbol.tsx";

/** A cover that opens "Choose cover", told by the pencil at its corner. */
export function CoverPencil({
  size,
  disabled = false,
  onPress,
  children,
}: {
  /** As the cover's; on the small one the pencil overlaps the corner. */
  size: "page" | "small";
  disabled?: boolean;
  onPress: () => void;
  children: ReactNode;
}) {
  const { t } = useTranslation("books");
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={t("covers.title")}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => pressed && styles.pressed}
    >
      {children}
      <View
        style={[styles.badge, styles[size], disabled && styles.disabled]}
        pointerEvents="none"
      >
        <PlatformSymbol
          name="pencil"
          size={size === "page" ? 16 : 14}
          // The badge is white in both appearances.
          color={lightColors.accent}
        />
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  badge: {
    position: "absolute",
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 999,
    backgroundColor: lightColors.white,
    boxShadow: "0 1px 4px rgba(0,0,0,0.35)",
  },
  page: { width: 32, height: 32, right: 6, bottom: 6 },
  small: { width: 28, height: 28, right: -6, bottom: -6 },
  pressed: { opacity: 0.6 },
  disabled: { opacity: 0.5 },
});
