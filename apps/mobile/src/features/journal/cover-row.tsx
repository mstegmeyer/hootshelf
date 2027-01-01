import type { ReadFormat } from "@hootshelf/core";
import { useTranslation } from "react-i18next";
import {
  FlatList,
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from "react-native";
import { themed, useColors, useThemed } from "../../use-colors.ts";
import { BookCover } from "../books/book-cover.tsx";
import { FormatSymbol } from "../books/format-symbol.tsx";
import { pageMargin } from "../shell/layout.ts";
import { WaitingMark } from "../sync/waiting-mark.tsx";

export type RowBook = {
  key: string;
  book: {
    id: string;
    title: string;
    authors: string[];
    thumbnailUrl: string | null;
  };
  /** Where it is, or the day it was finished. */
  line: string | null;
  /** Shown on the cover, unless it is a printed book. */
  format?: ReadFormat | null;
  rating?: number | null;
  /** Whether a change of it waits to be sent. */
  waiting: boolean;
};

const coverWidth = 92;
const gap = 12;
/** Larger text gets wider covers up to this, or its words would break. */
const widest = 1.6;
const titleLine = 18;
/** What fills the widest column, so that the first drawing shows no hole. */
const firstCovers = 7;

/**
 * Covers in a row that scrolls sideways out to the page's edges. It draws only
 * those near the screen, so every cell is equally wide, and as high as any
 * other whatever it says.
 */
export function CoverRow({
  books,
  onOpen,
}: {
  books: RowBook[];
  onOpen: (bookId: string) => void;
}) {
  const { fontScale } = useWindowDimensions();
  const width = Math.round(
    coverWidth * Math.min(widest, Math.max(1, fontScale)),
  );
  const hasStars = books.some(({ rating }) => rating != null);
  return (
    <FlatList
      horizontal
      data={books}
      keyExtractor={({ key }) => key}
      getItemLayout={(_, index) => ({
        length: width + gap,
        offset: (width + gap) * index,
        index,
      })}
      initialNumToRender={firstCovers}
      maxToRenderPerBatch={firstCovers}
      windowSize={3}
      showsHorizontalScrollIndicator={false}
      style={shapes.row}
      contentContainerStyle={shapes.covers}
      renderItem={({ item }) => (
        <CoverCell
          item={item}
          width={width}
          titleHeight={2 * titleLine * fontScale}
          hasStars={hasStars}
          onOpen={onOpen}
        />
      )}
    />
  );
}

function CoverCell({
  item,
  width,
  titleHeight,
  hasStars,
  onOpen,
}: {
  item: RowBook;
  width: number;
  titleHeight: number;
  /** Whether any book of the row has stars, and each keeps a line for them. */
  hasStars: boolean;
  onOpen: (bookId: string) => void;
}) {
  const styles = useThemed(themedStyles);
  const colors = useColors();
  const { t } = useTranslation(["reading", "library", "sync"]);
  const { book, line, format, rating, waiting } = item;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={[
        book.title,
        line,
        format && t(`library:format.${format}`),
        rating != null && t("review.stars", { rating }),
        waiting && t("sync:waitingMark"),
      ]
        .filter(Boolean)
        .join(", ")}
      onPress={() => onOpen(book.id)}
      style={({ pressed }) => [
        styles.cell,
        { width },
        pressed && styles.pressed,
      ]}
    >
      <BookCover
        id={book.id}
        title={book.title}
        authors={book.authors}
        thumbnailUrl={book.thumbnailUrl}
        size="grid"
        width={width}
      >
        {waiting && <WaitingMark iconOnly />}
        {(format === "ebook" || format === "audiobook") && (
          <View style={styles.badge}>
            <FormatSymbol format={format} size={13} color={colors.onInk} />
          </View>
        )}
      </BookCover>
      <Text
        style={[styles.title, { minHeight: titleHeight }]}
        numberOfLines={2}
      >
        {book.title}
      </Text>
      {line !== null && (
        <Text style={styles.line} numberOfLines={1}>
          {line}
        </Text>
      )}
      {hasStars && (
        <Text style={styles.stars} numberOfLines={1} adjustsFontSizeToFit>
          {rating == null ? " " : "★".repeat(rating) + "☆".repeat(5 - rating)}
        </Text>
      )}
    </Pressable>
  );
}

const shapes = StyleSheet.create({
  // A horizontal list would otherwise grow into the room below it.
  row: { flexGrow: 0, marginHorizontal: -pageMargin },
  covers: { paddingLeft: pageMargin, paddingRight: pageMargin - gap },
});

const themedStyles = themed((colors) =>
  StyleSheet.create({
    cell: { marginRight: gap },
    pressed: { opacity: 0.7 },
    badge: {
      position: "absolute",
      right: 6,
      bottom: 6,
      width: 26,
      height: 26,
      borderRadius: 13,
      borderWidth: 2,
      borderColor: colors.surface,
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: colors.ink,
    },
    title: {
      marginTop: 8,
      fontSize: 14,
      lineHeight: titleLine,
      fontWeight: "600",
      color: colors.ink,
    },
    line: {
      fontSize: 13,
      lineHeight: 18,
      fontVariant: ["tabular-nums"],
      color: colors.inkMuted,
    },
    stars: { fontSize: 14, lineHeight: 20, color: colors.accent },
  }),
);
