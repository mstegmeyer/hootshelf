import { clock, hitLeadMs } from "@hootshelf/core";
import { useTranslation } from "react-i18next";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { themed, useThemed } from "../../use-colors.ts";
import { playFrom } from "../player/open-audiobook.ts";
import type { LineHit } from "./queries.ts";

/** A line that was found; choosing it plays from a moment before it. */
export function LineHitRow({
  hit,
  inOneBook = false,
  onPlaying,
}: {
  hit: LineHit;
  inOneBook?: boolean;
  /** The player is open at the line. */
  onPlaying: () => void;
}) {
  const styles = useThemed(themedStyles);
  const { t } = useTranslation(["transcripts", "audiobooks"]);
  const chapter =
    hit.chapter &&
    (hit.chapter.title ||
      t("audiobooks:player.chapter", { number: hit.chapter.index + 1 }));
  const place = [inOneBook ? null : hit.title, chapter]
    .filter(Boolean)
    .join(" · ");
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityHint={t("playFrom", { time: clock(hit.start) })}
      onPress={async () => {
        if (await playFrom(hit, hit.start, hitLeadMs)) onPlaying();
      }}
      style={({ pressed }) => [styles.row, pressed && styles.pressed]}
    >
      <Text style={styles.time}>{clock(hit.start)}</Text>
      <View style={styles.found}>
        <Text style={styles.text}>{hit.text}</Text>
        {place !== "" && <Text style={styles.place}>{place}</Text>}
      </View>
    </Pressable>
  );
}

const themedStyles = themed((colors) =>
  StyleSheet.create({
    row: {
      flexDirection: "row",
      alignItems: "baseline",
      gap: 12,
      minHeight: 44,
      paddingVertical: 10,
    },
    pressed: { opacity: 0.6 },
    time: {
      minWidth: 56,
      fontSize: 13,
      lineHeight: 21,
      color: colors.inkMuted,
      fontVariant: ["tabular-nums"],
    },
    found: { flex: 1, gap: 2 },
    text: { fontSize: 15, lineHeight: 21, color: colors.ink },
    place: { fontSize: 13, lineHeight: 18, color: colors.inkMuted },
  }),
);
