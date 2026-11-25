import { router } from "expo-router";
import { useTranslation } from "react-i18next";
import { Pressable, StyleSheet, Text, View } from "react-native";
import type { LibraryItem } from "../../data/library.ts";
import { colors } from "../../theme.ts";
import { BookCover } from "../books/book-cover.tsx";

/** A book of the Library's grid: cover with badges, title and author. */
export function GridBook({
  item,
  width,
}: {
  item: LibraryItem;
  width: number;
}) {
  const { t } = useTranslation("library");
  const lent = item.availability === "lent";
  const read = item.reading?.status === "read";
  const progress =
    item.reading?.status === "reading" ? item.reading.progress : null;
  const authors = item.authors.join(", ");

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={[
        item.title,
        authors,
        lent && t("lentOutFilter"),
        read && t("youReadThis"),
        item.ebook && t("format.ebook"),
      ]
        .filter(Boolean)
        .join(", ")}
      onPress={() =>
        router.push({ pathname: "/books/[id]", params: { id: item.id } })
      }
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
        {lent && (
          <View style={styles.lentBadge}>
            <Text style={styles.lentText}>{t("lentOutFilter")}</Text>
          </View>
        )}
      </BookCover>
      <Text style={styles.title} numberOfLines={1}>
        {item.title}
      </Text>
      <Text style={styles.author} numberOfLines={1}>
        {authors}
      </Text>
      {item.ebook && (
        <View style={styles.ebookBadge}>
          <Text style={styles.ebookText}>{t("format.ebook")}</Text>
        </View>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  pressed: { opacity: 0.7 },
  readBadge: {
    position: "absolute",
    top: 6,
    right: 6,
    width: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: colors.white,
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
  lentBadge: {
    position: "absolute",
    bottom: 8,
    left: 12,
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
  ebookBadge: {
    marginTop: 4,
    alignSelf: "flex-start",
    paddingHorizontal: 8,
    borderRadius: 9,
    backgroundColor: "#e6e9e3",
  },
  ebookText: {
    fontSize: 12,
    lineHeight: 18,
    fontWeight: "500",
    color: colors.inkNav,
  },
});
