import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import {
  FlatList,
  Pressable,
  StyleSheet,
  useWindowDimensions,
  View,
} from "react-native";
import type { ShelfCopy, SpineBook } from "../../data/shelves.ts";
import { BookCover } from "../books/book-cover.tsx";
import { openBook, rootPath } from "../shell/chosen-book.ts";
import { pageMargin } from "../shell/layout.ts";
import { gridBookLabel } from "./grid-book-text.ts";
import { Plank, plankHeight } from "./plank.tsx";
import { useSearchStart } from "./use-search-start.ts";

const coverWidth = 76;
const coverHeight = coverWidth * 1.5;
const topSpace = 12;

/** As wide as the words below a cover need. */
const useCellWidth = () =>
  Math.max(1, useWindowDimensions().fontScale) * (coverWidth + 12);

/** Books that stand nowhere, which show their covers side by side on a plank. */
export function CoverStand<T>({
  items,
  search,
  keyOf,
  renderItem,
}: {
  items: T[];
  search: string;
  keyOf: (item: T) => string;
  /** A `StandingCover`. */
  renderItem: (item: T) => ReactNode;
}) {
  const cellWidth = useCellWidth();
  const row = useSearchStart<T>(search);
  return (
    <View style={styles.stand}>
      <View style={styles.plank}>
        <Plank />
      </View>
      <FlatList
        ref={row}
        horizontal
        data={items}
        keyExtractor={keyOf}
        renderItem={({ item }) => <>{renderItem(item)}</>}
        getItemLayout={(_items, index) => ({
          length: cellWidth,
          offset: pageMargin + index * cellWidth,
          index,
        })}
        // As on a shelf.
        windowSize={3}
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.covers}
      />
    </View>
  );
}

/** A book of a `CoverStand`, with what there is to say or do below the plank. */
export function StandingCover({
  book,
  lent = null,
  children,
}: {
  book: SpineBook;
  lent?: ShelfCopy["lent"];
  children: ReactNode;
}) {
  const { t } = useTranslation("library");
  return (
    <View style={{ width: useCellWidth() }}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={gridBookLabel(
          { ...book, reading: null },
          lent && { kind: "lent", name: lent.to, late: lent.late },
          t,
        )}
        onPress={() => openBook(rootPath.library, book.id)}
        style={({ pressed }) => pressed && styles.pressed}
      >
        <BookCover
          id={book.id}
          title={book.title}
          authors={book.authors}
          thumbnailUrl={book.thumbnailUrl}
          size="small"
          width={coverWidth}
        />
      </Pressable>
      <View style={styles.foot}>{children}</View>
    </View>
  );
}

const styles = StyleSheet.create({
  stand: { paddingTop: topSpace, paddingBottom: 24 },
  plank: {
    position: "absolute",
    top: topSpace + coverHeight,
    left: 0,
    right: 0,
  },
  covers: { paddingHorizontal: pageMargin },
  pressed: { opacity: 0.7 },
  foot: { marginTop: plankHeight, minHeight: 44, width: "100%" },
});
