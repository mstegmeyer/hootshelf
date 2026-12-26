import { nearestRate, rateRange } from "@hootshelf/core";
import { router, useIsFocused } from "expo-router";
import { useEffect } from "react";
import { useTranslation } from "react-i18next";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useFormat } from "../../format.ts";
import { themed, useThemed } from "../../use-colors.ts";
import { appPalettes } from "../shell/palette.ts";
import { ReaderSlider } from "../shell/slider.tsx";
import { titleFont } from "../shell/title-font.ts";
import { IconButton } from "./controls.tsx";
import { usePlayerSession } from "./player-session.ts";
import { changePlayerSettings } from "./settings.ts";

const marks = [0.5, 1, 1.5, 2];
const markWidth = 48;
// The slider counts whole steps, so no speed carries a rounding error.
const stepsOf = (rate: number) => Math.round(rate / rateRange.step);

export function SpeedSheet() {
  const palette = useThemed(appPalettes);
  const styles = useThemed(themedStyles);
  const { t } = useTranslation("audiobooks");
  const format = useFormat();
  const session = usePlayerSession();
  const focused = useIsFocused();
  useEffect(() => {
    if (!session && focused) router.back();
  }, [session, focused]);
  if (!session) return null;
  const { rate } = session;
  const label = (value: number) => `${format.number(value)}×`;
  const choose = (value: number) => {
    const next = nearestRate(value);
    if (next !== rate) changePlayerSettings({ rate: next });
  };
  const chooseSteps = (steps: number) => choose(steps * rateRange.step);

  return (
    <View collapsable={false} style={styles.sheet}>
      <Text style={styles.heading}>{t("player.speed")}</Text>
      <Text style={styles.value}>{label(rate)}</Text>
      <View style={styles.row}>
        <IconButton
          symbol="minus"
          label={t("player.slower")}
          size={22}
          disabled={rate <= rateRange.min}
          onPress={() => choose(rate - rateRange.step)}
        />
        <View style={styles.track}>
          <ReaderSlider
            value={stepsOf(rate)}
            min={stepsOf(rateRange.min)}
            max={stepsOf(rateRange.max)}
            step={1}
            label={t("player.speed")}
            valueText={label(rate)}
            palette={palette}
            onChange={chooseSteps}
            onRelease={chooseSteps}
          />
          <View style={styles.marks}>
            {marks.map((mark) => (
              <Pressable
                key={mark}
                accessibilityRole="button"
                accessibilityState={{ selected: mark === rate }}
                hitSlop={8}
                onPress={() => choose(mark)}
                style={styles.mark}
              >
                <Text
                  style={[styles.markLabel, mark === rate && styles.current]}
                >
                  {label(mark)}
                </Text>
              </Pressable>
            ))}
          </View>
        </View>
        <IconButton
          symbol="plus"
          label={t("player.faster")}
          size={22}
          disabled={rate >= rateRange.max}
          onPress={() => choose(rate + rateRange.step)}
        />
      </View>
    </View>
  );
}

const themedStyles = themed((colors) =>
  StyleSheet.create({
    sheet: { paddingHorizontal: 20, paddingTop: 24, paddingBottom: 32 },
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
    row: { flexDirection: "row", alignItems: "flex-start", gap: 12 },
    track: { flex: 1 },
    // Each label is centred under its place on the track, the outer two under its ends.
    marks: {
      flexDirection: "row",
      justifyContent: "space-between",
      marginHorizontal: -markWidth / 2,
    },
    mark: { width: markWidth, alignItems: "center" },
    markLabel: {
      fontSize: 13,
      lineHeight: 18,
      color: colors.inkMuted,
      fontVariant: ["tabular-nums"],
    },
    current: { fontWeight: "700", color: colors.accent },
  }),
);
