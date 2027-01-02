import type { HighlightColour } from "@hootshelf/core";
import { StyleSheet, Text, View } from "react-native";
import { fonts } from "../../theme.ts";
import { themed, useColors, useThemed } from "../../use-colors.ts";
import { MarkSign } from "./mark-sign.tsx";

/** Colour or ribbon, passage, note and where it is. */
export function MarkSummary({
  colour,
  ribbon,
  main,
  quotes,
  note,
  meta,
  full = false,
}: {
  colour: HighlightColour | null;
  ribbon: boolean;
  main: string;
  quotes: boolean;
  /** Left out where the note has its own line below. */
  note?: string | null;
  meta: string;
  /** For what can be read nowhere else. */
  full?: boolean;
}) {
  const styles = useThemed(themedStyles);
  const colors = useColors();
  return (
    <View style={styles.line}>
      <MarkSign colour={colour} ribbon={ribbon} color={colors.inkMuted} />
      <View style={styles.text}>
        <Text
          numberOfLines={full ? undefined : 4}
          style={[styles.main, quotes && styles.passage]}
        >
          {main}
        </Text>
        {note ? (
          <Text numberOfLines={full ? undefined : 2} style={styles.note}>
            {note}
          </Text>
        ) : null}
        {meta ? <Text style={styles.meta}>{meta}</Text> : null}
      </View>
    </View>
  );
}

const themedStyles = themed((colors) =>
  StyleSheet.create({
    line: { flexDirection: "row", gap: 12 },
    text: { flex: 1, gap: 2 },
    main: { fontSize: 16, lineHeight: 22, color: colors.ink },
    passage: { fontFamily: fonts.passage },
    note: {
      fontSize: 15,
      lineHeight: 20,
      fontWeight: "600",
      color: colors.ink,
    },
    meta: {
      fontSize: 13,
      lineHeight: 18,
      fontVariant: ["tabular-nums"],
      color: colors.inkMuted,
    },
  }),
);
