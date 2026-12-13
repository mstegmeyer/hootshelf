import { Stack } from "expo-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Pressable, StyleSheet, Text, View } from "react-native";
import {
  type ReaderTheme,
  saveReaderSettings,
  type Typeface,
  textSizes,
} from "../../data/reader-settings.ts";
import { useFormat } from "../../format.ts";
import { localDb } from "../../local-db.ts";
import { ReaderSymbol } from "./controls.tsx";
import { type Palette, palettes, useReaderLook } from "./palette.ts";
import { ReaderSlider } from "./slider.tsx";

const themeOptions: ReaderTheme[] = ["light", "sepia", "dark", "auto"];
const typefaceOptions: Typeface[] = ["book", "literata", "system"];
// Android names an asset font by its file, iOS by its PostScript name.
const literata =
  process.env.EXPO_OS === "android"
    ? "Literata_400Regular"
    : "Literata-Regular";

function Heading({ text, palette }: { text: string; palette: Palette }) {
  return <Text style={[styles.heading, { color: palette.muted }]}>{text}</Text>;
}

function ThemeTile({ theme }: { theme: ReaderTheme }) {
  if (theme !== "auto") {
    const colors = palettes[theme];
    return (
      <View style={[styles.tileFill, { backgroundColor: colors.page }]}>
        <Text style={[styles.sample, { color: colors.ink }]}>Aa</Text>
      </View>
    );
  }
  return (
    <View style={styles.autoTile}>
      <View style={[styles.autoHalf, { backgroundColor: palettes.light.page }]}>
        <Text style={[styles.sample, { color: palettes.light.ink }]}>A</Text>
      </View>
      <View style={[styles.autoHalf, { backgroundColor: palettes.dark.page }]}>
        <Text style={[styles.sample, { color: palettes.dark.ink }]}>a</Text>
      </View>
    </View>
  );
}

export function LookSheet() {
  const { t } = useTranslation("reader");
  const { number } = useFormat();
  const { palette, settings } = useReaderLook();
  const [dragged, setDragged] = useState<number | null>(null);
  const textSize = dragged ?? settings.textSize;
  const percent = t("percent", { percent: number(Math.round(textSize * 100)) });

  return (
    <View style={[styles.sheet, { backgroundColor: palette.sheet }]}>
      <Stack.Screen
        options={{ contentStyle: { backgroundColor: palette.sheet } }}
      />
      <Heading text={t("textSize")} palette={palette} />
      <View style={styles.sizeRow}>
        <Text style={[styles.smallA, { color: palette.ink }]}>A</Text>
        <View style={styles.slider}>
          <ReaderSlider
            value={textSize}
            min={textSizes.min}
            max={textSizes.max}
            step={textSizes.step}
            label={t("textSize")}
            valueText={percent}
            palette={palette}
            onChange={setDragged}
            onRelease={(value) => {
              setDragged(null);
              saveReaderSettings(localDb, { textSize: value });
            }}
          />
        </View>
        <Text style={[styles.largeA, { color: palette.ink }]}>A</Text>
      </View>

      <Heading text={t("theme")} palette={palette} />
      <View style={styles.tiles}>
        {themeOptions.map((theme) => {
          const selected = settings.theme === theme;
          return (
            <Pressable
              key={theme}
              accessibilityRole="button"
              accessibilityLabel={t(`themes.${theme}`)}
              accessibilityState={{ selected }}
              onPress={() => saveReaderSettings(localDb, { theme })}
              style={styles.tileColumn}
            >
              <View
                style={[
                  styles.tile,
                  selected
                    ? { borderWidth: 2, borderColor: palette.accent }
                    : {
                        borderWidth: StyleSheet.hairlineWidth,
                        borderColor: palette.line,
                      },
                ]}
              >
                <ThemeTile theme={theme} />
              </View>
              <Text style={[styles.tileLabel, { color: palette.ink }]}>
                {t(`themes.${theme}`)}
              </Text>
            </Pressable>
          );
        })}
      </View>

      <Heading text={t("typeface")} palette={palette} />
      <View>
        {typefaceOptions.map((typeface, index) => {
          const selected = settings.typeface === typeface;
          return (
            <Pressable
              key={typeface}
              accessibilityRole="button"
              accessibilityState={{ selected }}
              onPress={() => saveReaderSettings(localDb, { typeface })}
              style={[
                styles.face,
                index > 0 && {
                  borderTopWidth: StyleSheet.hairlineWidth,
                  borderTopColor: palette.line,
                },
              ]}
            >
              <Text
                style={[
                  styles.faceLabel,
                  { color: palette.ink },
                  typeface === "literata" && { fontFamily: literata },
                ]}
              >
                {t(`typefaces.${typeface}`)}
              </Text>
              {selected && (
                <ReaderSymbol
                  name="checkmark"
                  color={palette.accent}
                  size={18}
                />
              )}
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  sheet: { paddingHorizontal: 20, paddingTop: 24, paddingBottom: 32 },
  heading: {
    fontSize: 13,
    fontWeight: "600",
    marginTop: 8,
    marginBottom: 8,
  },
  sizeRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    marginBottom: 16,
  },
  slider: { flex: 1 },
  smallA: { fontSize: 13 },
  largeA: { fontSize: 22 },
  tiles: {
    flexDirection: "row",
    justifyContent: "space-between",
    marginBottom: 16,
  },
  tileColumn: { alignItems: "center", gap: 6 },
  tile: { width: 64, height: 64, borderRadius: 12, overflow: "hidden" },
  tileFill: { flex: 1, alignItems: "center", justifyContent: "center" },
  autoTile: { flex: 1, flexDirection: "row" },
  autoHalf: { flex: 1, alignItems: "center", justifyContent: "center" },
  sample: { fontFamily: literata, fontSize: 20 },
  tileLabel: { fontSize: 13 },
  face: {
    minHeight: 48,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  faceLabel: { fontSize: 17 },
});
