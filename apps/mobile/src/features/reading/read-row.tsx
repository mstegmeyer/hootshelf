import type { ReactNode } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import type { ReadingItem } from "../../data/reading.ts";
import { themed, useThemed } from "../../use-colors.ts";
import { WaitingMark } from "../sync/waiting-mark.tsx";
import { openBook } from "./open-book.ts";

/**
 * A row of the finished and abandoned lists: the book, then what is known of
 * its reading, and `action` on the right.
 */
export function ReadRow({
  item,
  meta,
  first,
  waiting,
  action,
}: {
  item: ReadingItem;
  meta: string;
  first: boolean;
  /** Whether it has changes that wait to be sent. */
  waiting: boolean;
  action?: ReactNode;
}) {
  const styles = useThemed(themedStyles);
  return (
    <View style={[styles.row, !first && styles.line]}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={[
          item.book.title,
          item.book.authors.join(", "),
          meta,
        ]
          .filter(Boolean)
          .join(", ")}
        onPress={() => openBook(item.book.id)}
        style={({ pressed }) => [styles.book, pressed && styles.pressed]}
      >
        <Text style={styles.title}>{item.book.title}</Text>
        <Text style={styles.author}>{item.book.authors.join(", ")}</Text>
        {meta !== "" && <Text style={styles.meta}>{meta}</Text>}
        {waiting && (
          <View style={styles.mark}>
            <WaitingMark />
          </View>
        )}
      </Pressable>
      {action}
    </View>
  );
}

const themedStyles = themed((colors) =>
  StyleSheet.create({
    row: {
      flexDirection: "row",
      alignItems: "center",
      gap: 12,
      paddingHorizontal: 14,
      paddingVertical: 12,
    },
    line: { borderTopWidth: 1, borderTopColor: colors.border },
    book: { flex: 1, gap: 2 },
    pressed: { opacity: 0.7 },
    title: {
      fontSize: 15,
      lineHeight: 20,
      fontWeight: "600",
      color: colors.ink,
    },
    author: { fontSize: 13, lineHeight: 18, color: colors.inkMuted },
    meta: { marginTop: 2, fontSize: 13, lineHeight: 18, color: colors.inkNav },
    mark: { marginTop: 4 },
  }),
);
