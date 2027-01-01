import { useTranslation } from "react-i18next";
import {
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from "react-native";
import type { LibraryItem } from "../../data/library.ts";
import { lightColors } from "../../theme.ts";
import { themed, useColors, useThemed } from "../../use-colors.ts";
import { BookCover } from "../books/book-cover.tsx";
import { FormatSymbol } from "../books/format-symbol.tsx";
import { CoverLink } from "../shell/cover-link.tsx";
import { PlatformSymbol } from "../shell/symbol.tsx";
import {
  type CoverMark,
  coverMark,
  formatBadges,
  gridBookLabel,
} from "./grid-book-text.ts";

/** A book of the Library's grid: cover with its marks, title and author. */
export function GridBook({
  item,
  late,
  width,
}: {
  item: LibraryItem;
  /** The books due back before today. */
  late: ReadonlySet<string>;
  width: number;
}) {
  const colors = useColors();
  const styles = useThemed(themedStyles);
  const { t } = useTranslation("library");
  const mark = coverMark(item, late);
  const authors = item.authors.join(", ");
  const badges = formatBadges(item);
  const { fontScale } = useWindowDimensions();

  return (
    <CoverLink tab="library" bookId={item.id}>
      {(onPress, source) => (
        <Pressable
          // A link would call itself one.
          role="button"
          accessibilityLabel={gridBookLabel(item, mark, t)}
          onPress={onPress}
        >
          {({ pressed }) => (
            // Kept as a view, so that a press does not move the cover to
            // another parent.
            <View collapsable={false} style={pressed && styles.pressed}>
              {source(
                <BookCover
                  id={item.id}
                  title={item.title}
                  authors={item.authors}
                  thumbnailUrl={item.thumbnailUrl}
                  size="grid"
                  width={width}
                  topSpace={mark ? markSpace(fontScale) : undefined}
                >
                  {mark ? (
                    <Mark mark={mark} />
                  ) : (
                    item.reading?.status === "read" && (
                      <View style={styles.readBadge}>
                        <View style={styles.check} />
                      </View>
                    )
                  )}
                  {badges.length > 0 && (
                    <View style={styles.formats}>
                      {badges.map((key) => (
                        <FormatSymbol
                          key={key}
                          format={
                            key === "format.ebook" ? "ebook" : "audiobook"
                          }
                          size={12}
                          color={colors.accent}
                        />
                      ))}
                    </View>
                  )}
                </BookCover>,
              )}
              <Text style={styles.title} numberOfLines={2}>
                {item.title}
              </Text>
              <Text style={styles.author} numberOfLines={1}>
                {authors}
              </Text>
            </View>
          )}
        </Pressable>
      )}
    </CoverLink>
  );
}

const maxMarkScale = 1.5;

/** What the mark takes of the cover's top, with a little air below it. */
const markSpace = (fontScale: number) =>
  markStyles.mark.top +
  Math.max(
    markStyles.mark.minHeight,
    markStyles.text.lineHeight * Math.min(fontScale, maxMarkScale) +
      2 * (markStyles.mark.paddingVertical + markStyles.mark.borderWidth),
  ) +
  4;

/**
 * Who has the book, or how far you are in it. Its text stops growing early,
 * because it would hide the cover, and the card's label says the same.
 */
function Mark({ mark }: { mark: CoverMark }) {
  const { t } = useTranslation("reading");
  const late = mark.kind === "lent" && mark.late;
  const color = late ? lightColors.onAccent : lightColors.ink;
  return (
    <View style={[markStyles.mark, late && markStyles.late]}>
      {mark.kind === "lent" && (
        <PlatformSymbol
          name="arrow.left.arrow.right"
          size={14}
          color={color}
          contain
        />
      )}
      <Text
        style={[markStyles.text, { color }]}
        numberOfLines={1}
        maxFontSizeMultiplier={maxMarkScale}
      >
        {mark.kind === "lent"
          ? mark.name
          : t("percent", { percent: mark.percent })}
      </Text>
    </View>
  );
}

// Light also in the dark appearance, as the covers are the same there.
const markStyles = StyleSheet.create({
  mark: {
    position: "absolute",
    top: 6,
    right: 6,
    maxWidth: "70%",
    minHeight: 26,
    paddingVertical: 3,
    paddingHorizontal: 8,
    borderWidth: 1,
    borderColor: lightColors.control,
    borderRadius: 18,
    backgroundColor: lightColors.surface,
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    boxShadow: "0 1px 4px rgba(0, 0, 0, 0.3)",
  },
  late: {
    borderColor: lightColors.danger,
    backgroundColor: lightColors.danger,
  },
  text: { flexShrink: 1, fontSize: 13, lineHeight: 18, fontWeight: "600" },
});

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
    title: {
      marginTop: 8,
      fontSize: 14.5,
      lineHeight: 18,
      fontWeight: "600",
      color: colors.ink,
    },
    author: {
      marginTop: 2,
      fontSize: 13,
      lineHeight: 17,
      color: colors.inkMuted,
    },
    formats: {
      position: "absolute",
      right: 6,
      bottom: 8,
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
