import {
  type HighlightColour,
  highlightColours,
  highlightTints,
} from "@hootshelf/core";
import { useTranslation } from "react-i18next";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useIsDark } from "../../use-colors.ts";
import { useReaderLook } from "../reader/look.ts";
import { useReaderSession } from "../reader/reader-session.ts";
import { PlatformSymbol } from "../shell/symbol.tsx";

/**
 * The highlight tints where marks are shown: those of the reader's theme over
 * an open book, otherwise those of the device's appearance.
 */
export function useTints() {
  const reading = useReaderSession() !== null;
  const { theme } = useReaderLook();
  const dark = useIsDark();
  return highlightTints[reading ? theme : dark ? "dark" : "light"];
}

/** The four colours, each with its name; the chosen one ticked. */
export function ColourChoice({
  value,
  onChange,
  ink,
  muted,
}: {
  value: HighlightColour;
  onChange: (colour: HighlightColour) => void;
  ink: string;
  muted: string;
}) {
  const { t } = useTranslation("marks");
  const tints = useTints();
  return (
    <View
      style={styles.choices}
      accessibilityRole="radiogroup"
      accessibilityLabel={t("colour")}
    >
      {highlightColours.map((colour) => {
        const chosen = colour === value;
        return (
          <Pressable
            key={colour}
            accessibilityRole="radio"
            accessibilityState={{ checked: chosen }}
            onPress={() => onChange(colour)}
            style={styles.choice}
          >
            <View
              style={[
                styles.circle,
                {
                  backgroundColor: tints[colour],
                  borderColor: chosen ? ink : muted,
                  borderWidth: chosen ? 2 : 1,
                },
              ]}
            >
              {chosen && (
                <PlatformSymbol name="checkmark" size={14} color={ink} />
              )}
            </View>
            <Text
              style={[styles.name, { color: ink }, chosen && styles.chosen]}
            >
              {t(colour)}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  choices: { flexDirection: "row" },
  choice: { flex: 1, minHeight: 56, alignItems: "center", gap: 4 },
  circle: {
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: "center",
    justifyContent: "center",
  },
  name: { fontSize: 13, lineHeight: 18 },
  chosen: { fontWeight: "600" },
});
