import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { themed, useThemed } from "../../use-colors.ts";

const teaserLines = 3;

/** A book's description, cut to three lines until "See more" opens it. */
export function Description({ text }: { text: string }) {
  const styles = useThemed(themedStyles);
  const { t } = useTranslation("books");
  const [cut, setCut] = useState(false);
  const [expanded, setExpanded] = useState(false);
  // Paragraph breaks would use up the teaser's few lines.
  const teaser = text.replace(/\s*\n\s*/g, " ");

  return (
    <View>
      {expanded ? (
        <Text style={styles.text}>{text}</Text>
      ) : (
        <View>
          <Text style={styles.text} numberOfLines={teaserLines}>
            {teaser}
          </Text>
          {/* Unseen, to learn whether the teaser cuts anything off. */}
          <Text
            style={[styles.text, styles.measure]}
            onTextLayout={(event) =>
              setCut(event.nativeEvent.lines.length > teaserLines)
            }
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
          >
            {teaser}
          </Text>
        </View>
      )}
      {(expanded || cut) && (
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ expanded }}
          hitSlop={{ top: 12, bottom: 12, right: 24 }}
          onPress={() => setExpanded(!expanded)}
          style={({ pressed }) => [styles.toggle, pressed && styles.pressed]}
        >
          <Text style={styles.toggleLabel}>
            {t(expanded ? "page.seeLess" : "page.seeMore")}
          </Text>
        </Pressable>
      )}
    </View>
  );
}

const themedStyles = themed((colors) =>
  StyleSheet.create({
    text: { fontSize: 14, lineHeight: 20, color: colors.ink },
    measure: {
      position: "absolute",
      top: 0,
      left: 0,
      right: 0,
      opacity: 0,
      pointerEvents: "none",
    },
    toggle: { alignSelf: "flex-start" },
    pressed: { opacity: 0.5 },
    toggleLabel: {
      fontSize: 14,
      lineHeight: 20,
      fontWeight: "600",
      color: colors.accent,
    },
  }),
);
