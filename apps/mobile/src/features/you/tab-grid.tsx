import { useState } from "react";
import { useTranslation } from "react-i18next";
import {
  type LayoutRectangle,
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from "react-native";
import Animated, { LinearTransition } from "react-native-reanimated";
import { themed, useColors, useThemed } from "../../use-colors.ts";
import { buttonSpring } from "../shell/form-controls.tsx";
import { pageMargin, readableWidth } from "../shell/layout.ts";
import { usePaneWidth } from "../shell/pane-width.tsx";
import { PlatformSymbol, type SymbolName } from "../shell/symbol.tsx";
import { tabFit, tabGrid, type YouTab, youTabs } from "./tabs.ts";

const icons: Record<YouTab, SymbolName> = {
  you: "person.crop.circle",
  listening: "headphones",
  phone: "iphone",
  household: "person.2",
  genres: "tag",
  about: "info.circle",
};

const slide = LinearTransition.springify()
  .mass(buttonSpring.mass)
  .stiffness(buttonSpring.stiffness)
  .damping(buttonSpring.damping);

/** All tabs at once, so that none has to be found by scrolling. */
export function TabGrid({
  tab: chosen,
  onChoose,
}: {
  tab: YouTab;
  onChoose: (tab: YouTab) => void;
}) {
  const colors = useColors();
  const styles = useThemed(themedStyles);
  const { t } = useTranslation("you");
  const { fontScale } = useWindowDimensions();
  const pane = usePaneWidth();
  const [measured, setMeasured] = useState<number>();
  const width = measured ?? Math.min(pane - 2 * pageMargin, readableWidth);
  const { columns, largestText } = tabFit(width, fontScale);
  const cell = Math.floor(
    (width - 2 * tabGrid.padding - (columns - 1) * tabGrid.gap) / columns,
  );
  const [places, setPlaces] = useState<
    Partial<Record<YouTab, LayoutRectangle>>
  >({});
  const place = places[chosen];

  return (
    <View
      accessibilityRole="tablist"
      onLayout={({ nativeEvent }) => setMeasured(nativeEvent.layout.width)}
      style={styles.grid}
    >
      {place && (
        <Animated.View
          layout={slide}
          style={[
            styles.thumb,
            {
              left: place.x,
              top: place.y,
              width: place.width,
              height: place.height,
            },
          ]}
        />
      )}
      {youTabs.map((tab) => {
        const isChosen = tab === chosen;
        const color = isChosen ? colors.accentHover : colors.inkMuted;
        return (
          <Pressable
            key={tab}
            accessibilityRole="tab"
            accessibilityLabel={t(`tabs.${tab}`)}
            accessibilityState={{ selected: isChosen }}
            onLayout={({ nativeEvent: { layout } }) =>
              setPlaces((before) => ({ ...before, [tab]: layout }))
            }
            onPress={() => onChoose(tab)}
            style={({ pressed }) => [
              styles.tab,
              { width: cell },
              isChosen && !place && styles.chosen,
              pressed && !isChosen && styles.pressed,
            ]}
          >
            <PlatformSymbol name={icons[tab]} size={21} color={color} contain />
            <Text
              maxFontSizeMultiplier={largestText}
              style={[styles.word, { color }]}
            >
              {t(`tabs.${tab}`)}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const themedStyles = themed((colors) =>
  StyleSheet.create({
    grid: {
      flexDirection: "row",
      flexWrap: "wrap",
      gap: tabGrid.gap,
      padding: tabGrid.padding,
      borderRadius: 22,
      backgroundColor: colors.raised,
    },
    thumb: {
      position: "absolute",
      borderRadius: 17,
      backgroundColor: colors.accentTint,
    },
    tab: {
      minHeight: 56,
      gap: 4,
      paddingHorizontal: tabGrid.inner,
      paddingVertical: 5,
      borderRadius: 17,
      alignItems: "center",
      justifyContent: "center",
    },
    chosen: { backgroundColor: colors.accentTint },
    pressed: { opacity: 0.5 },
    word: {
      fontSize: 14,
      lineHeight: 18,
      fontWeight: "600",
      textAlign: "center",
    },
  }),
);
