import { router, useIsFocused } from "expo-router";
import { useEffect } from "react";
import { useTranslation } from "react-i18next";
import { StyleSheet, Text, View } from "react-native";
import { themed, useThemed } from "../../use-colors.ts";
import { sheetMargin } from "../shell/layout.ts";
import { useSheetBottom } from "../shell/sheet.tsx";
import { useSheetSides } from "../shell/side-space.tsx";
import { titleFont } from "../shell/title-font.ts";
import { usePlayerSession } from "./player-session.ts";
import { SpeedSlider, useSpeedLabel } from "./speed-slider.tsx";

export function SpeedSheet() {
  const styles = useThemed(themedStyles);
  const { t } = useTranslation("audiobooks");
  const label = useSpeedLabel();
  const bottom = useSheetBottom();
  const sides = useSheetSides(sheetMargin);
  const session = usePlayerSession();
  const focused = useIsFocused();
  useEffect(() => {
    if (!session && focused) router.back();
  }, [session, focused]);
  if (!session) return null;

  return (
    <View
      collapsable={false}
      style={[styles.sheet, sides, { paddingBottom: bottom + 32 }]}
    >
      <Text style={styles.heading}>{t("player.speed")}</Text>
      <Text style={styles.value}>{label(session.rate)}</Text>
      <SpeedSlider rate={session.rate} />
    </View>
  );
}

const themedStyles = themed((colors) =>
  StyleSheet.create({
    sheet: { paddingHorizontal: 20, paddingTop: 24 },
    heading: {
      ...titleFont,
      fontSize: 20,
      lineHeight: 26,
      color: colors.ink,
    },
    value: {
      marginTop: 8,
      marginBottom: 4,
      fontSize: 34,
      lineHeight: 41,
      fontWeight: "600",
      textAlign: "center",
      color: colors.ink,
      fontVariant: ["tabular-nums"],
    },
  }),
);
