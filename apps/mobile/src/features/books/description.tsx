import { useState } from "react";
import { useTranslation } from "react-i18next";
import {
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from "react-native";
import { themed, useThemed } from "../../use-colors.ts";

const teaserLines = 3;
/** Beyond this text size, the column beside the cover is too narrow to read. */
const largeText = 1.3;

/**
 * A book's description, cut to three lines beside its cover, with "See more"
 * opening it at the page's full width. The header places it: `beside` goes
 * under the book's facts, `below` under cover and text.
 */
export function useDescription(text: string | null) {
  const { fontScale } = useWindowDimensions();
  const [expanded, setExpanded] = useState(false);
  if (!text) return { beside: null, below: null };

  const view = (
    <Description
      text={text}
      expanded={expanded}
      onToggle={() => setExpanded(!expanded)}
    />
  );
  return expanded || fontScale > largeText
    ? { beside: null, below: view }
    : { beside: view, below: null };
}

function Description({
  text,
  expanded,
  onToggle,
}: {
  text: string;
  expanded: boolean;
  onToggle: () => void;
}) {
  const styles = useThemed(themedStyles);
  const { t } = useTranslation("books");
  const [cut, setCut] = useState(false);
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
          onPress={onToggle}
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
