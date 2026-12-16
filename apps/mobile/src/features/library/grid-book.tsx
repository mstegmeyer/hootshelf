import { useTranslation } from "react-i18next";
import { Pressable, StyleSheet, Text, View } from "react-native";
import type { LibraryItem } from "../../data/library.ts";
import { themed, useColors, useThemed } from "../../use-colors.ts";
import { BookCover } from "../books/book-cover.tsx";
import { FormatSymbol } from "../books/format-symbol.tsx";
import { openBook } from "../shell/chosen-book.ts";
import { formatBadges, gridBookLabel } from "./grid-book-text.ts";

/** A book of the Library's grid: cover with badges, title and author. */
export function GridBook({
  item,
  width,
}: {
  item: LibraryItem;
  width: number;
}) {
  const colors = useColors();
  const styles = useThemed(themedStyles);
  const { t } = useTranslation("library");
  const lent = item.availability === "lent";
  const read = item.reading?.status === "read";
  const progress =
    item.reading?.status === "reading" ? item.reading.progress : null;
  const authors = item.authors.join(", ");
  const badges = formatBadges(item);

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={gridBookLabel(item, (key) => t(key))}
      onPress={() => openBook("/", item.id)}
      style={({ pressed }) => pressed && styles.pressed}
    >
      <BookCover
        id={item.id}
        title={item.title}
        authors={item.authors}
        thumbnailUrl={item.thumbnailUrl}
        size="grid"
        width={width}
      >
        {read && (
          <View style={styles.readBadge}>
            <View style={styles.check} />
          </View>
        )}
        {progress !== null && (
          <View style={styles.progressTrack}>
            <View style={[styles.progress, { width: `${progress}%` }]} />
          </View>
        )}
        {/* The lent chip and the formats share the bottom edge; on a narrow
            cover the formats move up a line. */}
        <View style={styles.bottomBadges}>
          {lent && (
            <View style={styles.lentBadge}>
              <Text style={styles.lentText}>{t("lentOutFilter")}</Text>
            </View>
          )}
          {badges.length > 0 && (
            <View style={styles.formats}>
              {badges.map((key) => (
                <FormatSymbol
                  key={key}
                  format={key === "format.ebook" ? "ebook" : "audiobook"}
                  size={12}
                  color={colors.accent}
                />
              ))}
            </View>
          )}
        </View>
      </BookCover>
      <Text style={styles.title} numberOfLines={2}>
        {item.title}
      </Text>
      <Text style={styles.author} numberOfLines={1}>
        {authors}
      </Text>
    </Pressable>
  );
}

const themedStyles = themed((colors) =>
  StyleSheet.create({
    pressed: { opacity: 0.7 },
    readBadge: {
      position: "absolute",
      top: 6,
      right: 6,
      width: 18,
      height: 18,
      borderRadius: 9,
      backgroundColor: colors.surface,
      alignItems: "center",
      justifyContent: "center",
    },
    check: {
      width: 5,
      height: 9,
      marginTop: -2,
      borderRightWidth: 2,
      borderBottomWidth: 2,
      borderColor: colors.accent,
      transform: [{ rotate: "45deg" }],
    },
    progressTrack: {
      position: "absolute",
      left: 4,
      right: 0,
      bottom: 0,
      height: 4,
      backgroundColor: "rgba(255,255,255,0.35)",
    },
    progress: { height: 4, backgroundColor: colors.white },
    bottomBadges: {
      position: "absolute",
      right: 6,
      bottom: 8,
      left: 12,
      flexDirection: "row",
      flexWrap: "wrap-reverse",
      alignItems: "center",
      gap: 4,
    },
    lentBadge: {
      paddingHorizontal: 7,
      borderRadius: 9,
      backgroundColor: colors.lentTint,
    },
    lentText: {
      fontSize: 11,
      lineHeight: 18,
      fontWeight: "600",
      color: colors.lent,
    },
    title: {
      marginTop: 6,
      fontSize: 13,
      lineHeight: 16,
      fontWeight: "600",
      color: colors.ink,
    },
    author: { fontSize: 12, lineHeight: 16, color: colors.inkMuted },
    formats: {
      marginLeft: "auto",
      height: 18,
      paddingHorizontal: 6,
      borderRadius: 9,
      backgroundColor: colors.surface,
      flexDirection: "row",
      alignItems: "center",
      gap: 4,
    },
  }),
);
