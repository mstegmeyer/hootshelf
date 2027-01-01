import { formatPath } from "@hootshelf/core";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import {
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from "react-native";
import type { NextBooks as Next } from "../../data/reading.ts";
import { lightColors } from "../../theme.ts";
import { BookCover } from "../books/book-cover.tsx";
import { largeTextScale } from "../shell/layout.ts";

type NextBook = Next["items"][number];

const gap = 10;
/** The chosen cover's line and the room between the two. */
const line = 3;

/** Up to four books to read next; a press chooses one, a second takes it back. */
export function NextBooks({
  books,
  chosen,
  onChoose,
}: {
  books: NextBook[];
  chosen: string | null;
  onChoose: (bookId: string | null) => void;
}) {
  const { t } = useTranslation(["finish", "library", "reading"]);
  const { fontScale } = useWindowDimensions();
  const columns = fontScale > largeTextScale ? 2 : 4;
  const [width, setWidth] = useState(0);
  const column = Math.floor((width - gap * (columns - 1)) / columns);

  const where = (book: NextBook) => {
    const shelf = formatPath(book.locationPath.slice(-1));
    if (shelf) return t("onPlace", { place: shelf });
    if (book.ebook) return t("library:format.ebook");
    if (book.audiobook) return t("library:format.audiobook");
    return book.borrowed ? t("reading:want.borrowed") : t("atHome");
  };

  return (
    <View style={styles.section}>
      <Text accessibilityRole="header" style={styles.heading}>
        {t("next")}
      </Text>
      <View
        style={styles.grid}
        onLayout={(event) => setWidth(event.nativeEvent.layout.width)}
      >
        {width > 0 &&
          books.map((book) => {
            const isChosen = book.bookId === chosen;
            const place = where(book);
            return (
              <Pressable
                key={book.bookId}
                accessibilityRole="button"
                accessibilityLabel={`${book.title}, ${place}`}
                accessibilityState={{ selected: isChosen }}
                onPress={() => onChoose(isChosen ? null : book.bookId)}
                style={({ pressed }) => [
                  { width: column },
                  styles.book,
                  pressed && styles.pressed,
                ]}
              >
                <View style={[styles.frame, isChosen && styles.chosen]}>
                  <BookCover
                    id={book.bookId}
                    title={book.title}
                    authors={book.authors}
                    thumbnailUrl={book.thumbnailUrl}
                    size="grid"
                    width={column - 4 * line}
                  />
                </View>
                <Text numberOfLines={2} style={styles.title}>
                  {book.title}
                </Text>
                <Text style={styles.place}>{place}</Text>
              </Pressable>
            );
          })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  section: { alignSelf: "stretch", gap: 12 },
  heading: {
    fontSize: 19,
    lineHeight: 25,
    fontWeight: "700",
    color: lightColors.white,
  },
  grid: { flexDirection: "row", flexWrap: "wrap", gap },
  book: { alignItems: "center", gap: 4 },
  pressed: { opacity: 0.5 },
  frame: {
    padding: line,
    borderWidth: line,
    borderRadius: 9,
    borderColor: "transparent",
    marginBottom: 3,
  },
  chosen: { borderColor: lightColors.white },
  title: {
    fontSize: 14,
    lineHeight: 18,
    fontWeight: "600",
    textAlign: "center",
    color: lightColors.white,
  },
  place: {
    fontSize: 13,
    lineHeight: 17,
    textAlign: "center",
    color: "rgba(255, 255, 255, 0.84)",
  },
});
