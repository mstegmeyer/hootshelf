import type { ReadFormat } from "@hootshelf/core";
import { useTranslation } from "react-i18next";
import {
  FlatList,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from "react-native";
import { themed, useColors, useThemed } from "../../use-colors.ts";
import { BookCover } from "../books/book-cover.tsx";
import { FormatSymbol } from "../books/format-symbol.tsx";
import { CoverLink } from "../shell/cover-link.tsx";
import { pageMargin } from "../shell/layout.ts";
import { usePaneWidth } from "../shell/pane-width.tsx";
import { WaitingMark } from "../sync/waiting-mark.tsx";
import { coverCell } from "./lists-layout.ts";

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

const gap = 12;
const textLine = 18;
/** What fills the widest column, so that the first drawing shows no hole. */
const firstCovers = 7;

/**
 * Covers in a row that scrolls sideways out to the page's edges. It draws only
 * those near the screen, so every cell is equally wide, and as high as any
 * other whatever it says.
 */
export function CoverRow({
  books,
  says,
  fromPage,
  onChange,
}: {
  books: RowBook[];
  /** What a book's `line` is: a place may need two, a day leaves room for the author. */
  says: "place" | "day";
  /** Whether the row is on a page above the Journal, see `openFromPage`. */
  fromPage?: boolean;
  /** Changes one's own entry: a long press, and the same for a screen reader. */
  onChange?: (item: RowBook) => void;
}) {
  const { fontScale } = useWindowDimensions();
  const { width, cover } = coverCell(
    fontScale,
    usePaneWidth() - 2 * pageMargin,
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
          coverWidth={cover}
          says={says}
          placeHeight={2 * textLine * fontScale}
          hasStars={hasStars}
          fromPage={fromPage}
          onChange={onChange}
        />
      )}
    />
  );
}

function CoverCell({
  item,
  width,
  coverWidth,
  says,
  placeHeight,
  hasStars,
  fromPage,
  onChange,
}: {
  item: RowBook;
  width: number;
  coverWidth: number;
  says: "place" | "day";
  placeHeight: number;
  /** Whether any book of the row has stars, and each keeps a line for them. */
  hasStars: boolean;
  fromPage?: boolean;
  onChange?: (item: RowBook) => void;
}) {
  const styles = useThemed(themedStyles);
  const colors = useColors();
  const { t } = useTranslation(["reading", "library", "sync"]);
  const change = onChange && (() => onChange(item));
  const changeLabel = t("changeEntry");
  const { book, line, format, rating, waiting } = item;
  const authors = book.authors.join(", ");
  const isPlace = says === "place";
  return (
    <CoverLink
      tab="journal"
      bookId={book.id}
      fromPage={fromPage}
      accessibilityLabel={[
        book.title,
        authors,
        line,
        format && t(`library:format.${format}`),
        rating != null && t("review.stars", { rating }),
        waiting && t("sync:waitingMark"),
      ]
        .filter(Boolean)
        .join(", ")}
      accessibilityActions={
        change && [{ name: changeLabel, label: changeLabel }]
      }
      onAccessibilityAction={change && (() => change())}
      onLongPress={change}
      style={[styles.cell, { width }]}
      pressedStyle={styles.pressed}
    >
      {(source) => (
        <>
          {source(
            <BookCover
              id={book.id}
              title={book.title}
              authors={book.authors}
              thumbnailUrl={book.thumbnailUrl}
              size="grid"
              width={coverWidth}
            >
              {waiting && <WaitingMark iconOnly />}
              {(format === "ebook" || format === "audiobook") && (
                <View style={styles.badge}>
                  <FormatSymbol
                    format={format}
                    size={13}
                    color={colors.onInk}
                  />
                </View>
              )}
            </BookCover>,
          )}
          <View style={styles.heading}>
            {/* Two lines for any title; a short one leaves the second to the author. */}
            <Text style={styles.title}>{" \n "}</Text>
            <View style={styles.over}>
              <Text style={styles.title} numberOfLines={2}>
                {book.title}
              </Text>
              {!isPlace && (
                <Text style={styles.line} numberOfLines={1}>
                  {authors}
                </Text>
              )}
            </View>
          </View>
          {line !== null && (
            <Text
              style={[styles.line, isPlace && { minHeight: placeHeight }]}
              numberOfLines={isPlace ? 2 : 1}
            >
              {line}
            </Text>
          )}
          {hasStars && (
            <Text style={styles.stars} numberOfLines={1} adjustsFontSizeToFit>
              {rating == null
                ? " "
                : "★".repeat(rating) + "☆".repeat(5 - rating)}
            </Text>
          )}
        </>
      )}
    </CoverLink>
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
    heading: { marginTop: 8, overflow: "hidden" },
    over: { position: "absolute", top: 0, left: 0, right: 0 },
    title: {
      fontSize: 14,
      lineHeight: textLine,
      fontWeight: "600",
      color: colors.ink,
    },
    line: {
      fontSize: 13,
      lineHeight: textLine,
      fontVariant: ["tabular-nums"],
      color: colors.inkMuted,
    },
    stars: { fontSize: 14, lineHeight: 20, color: colors.accent },
  }),
);
