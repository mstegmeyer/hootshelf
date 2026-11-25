import { Pressable, StyleSheet, Text } from "react-native";
import type { ReadingItem } from "../../data/reading.ts";
import { colors } from "../../theme.ts";
import { openBook } from "./open-book.ts";

/** A row of the finished and abandoned lists: the book, then what is known of its reading. */
export function ReadRow({
  item,
  meta,
  first,
}: {
  item: ReadingItem;
  meta: string;
  first: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={[item.book.title, item.book.authors.join(", "), meta]
        .filter(Boolean)
        .join(", ")}
      onPress={() => openBook(item.book.id)}
      style={({ pressed }) => [
        styles.row,
        !first && styles.line,
        pressed && styles.pressed,
      ]}
    >
      <Text style={styles.title}>{item.book.title}</Text>
      <Text style={styles.author}>{item.book.authors.join(", ")}</Text>
      {meta !== "" && <Text style={styles.meta}>{meta}</Text>}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { gap: 2, paddingHorizontal: 14, paddingVertical: 12 },
  line: { borderTopWidth: 1, borderTopColor: colors.border },
  pressed: { opacity: 0.7 },
  title: {
    fontSize: 15,
    lineHeight: 20,
    fontWeight: "600",
    color: colors.ink,
  },
  author: { fontSize: 13, lineHeight: 18, color: colors.inkMuted },
  meta: { marginTop: 2, fontSize: 13, lineHeight: 18, color: colors.inkNav },
});
