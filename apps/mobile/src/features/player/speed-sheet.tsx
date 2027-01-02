import { nearestRate, rateRange, timeLeft } from "@hootshelf/core";
import { router, useIsFocused } from "expo-router";
import { useEffect } from "react";
import { useTranslation } from "react-i18next";
import { StyleSheet, Text, View } from "react-native";
import { playerSettings } from "../../data/player-settings.ts";
import { useFormat } from "../../format.ts";
import { localDb } from "../../local-db.ts";
import { themed, useThemed } from "../../use-colors.ts";
import { ChoicePill } from "../shell/choice-pill.tsx";
import { sheetMargin } from "../shell/layout.ts";
import { appPalettes } from "../shell/palette.ts";
import { useSheetBottom } from "../shell/sheet.tsx";
import { useSheetSides } from "../shell/side-space.tsx";
import { ReaderSlider } from "../shell/slider.tsx";
import { titleFont } from "../shell/title-font.ts";
import {
  getPlayerSession,
  previewRate,
  usePlayerSession,
} from "./player-session.ts";
import { changePlayerSettings } from "./settings.ts";
import { stepsOf, useSpeedLabel } from "./speed-slider.tsx";

const chips = [1, 1.25, 1.5, 2];
const rateOf = (steps: number) => nearestRate(steps * rateRange.step);

function keepRate(rate: number) {
  previewRate(rate);
  if (rate !== playerSettings(localDb).rate) changePlayerSettings({ rate });
}

export function SpeedSheet() {
  const styles = useThemed(themedStyles);
  const { t } = useTranslation("audiobooks");
  const label = useSpeedLabel();
  const format = useFormat();
  const palette = useThemed(appPalettes);
  const bottom = useSheetBottom();
  const sides = useSheetSides(sheetMargin);
  const session = usePlayerSession();
  const focused = useIsFocused();
  useEffect(() => {
    if (!session && focused) router.back();
  }, [session, focused]);
  // A sheet closed in the middle of a drag never hears of the release.
  useEffect(
    () => () => {
      const rate = getPlayerSession()?.rate;
      if (rate) keepRate(rate);
    },
    [],
  );
  if (!session) return null;

  return (
    <View
      collapsable={false}
      style={[styles.sheet, sides, { paddingBottom: bottom + 32 }]}
    >
      <Text style={styles.heading}>{t("player.speed")}</Text>
      <Text style={styles.value}>{label(session.rate)}</Text>
      <ReaderSlider
        value={stepsOf(session.rate)}
        min={stepsOf(rateRange.min)}
        max={stepsOf(rateRange.max)}
        step={1}
        label={t("player.speed")}
        valueText={label(session.rate)}
        palette={palette}
        onChange={(steps) => previewRate(rateOf(steps))}
        onRelease={(steps) => keepRate(rateOf(steps))}
      />
      <View style={styles.chips}>
        {chips.map((chip) => (
          <ChoicePill
            key={chip}
            label={label(chip)}
            selected={chip === session.rate}
            onPress={() => keepRate(chip)}
          />
        ))}
      </View>
      <Text style={styles.rest}>
        {t("player.restTakes", {
          time: format.length(
            timeLeft(session.line.duration - session.time, session.rate),
          ),
        })}
      </Text>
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
    chips: {
      flexDirection: "row",
      flexWrap: "wrap",
      justifyContent: "center",
      gap: 8,
      marginTop: 8,
    },
    rest: {
      marginTop: 16,
      textAlign: "center",
      fontSize: 15,
      lineHeight: 20,
      color: colors.inkMuted,
    },
  }),
);
