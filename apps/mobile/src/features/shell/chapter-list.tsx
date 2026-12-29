import { useState } from "react";
import {
  FlatList,
  type ListRenderItem,
  StyleSheet,
  View,
  type ViewStyle,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

export const chapterRowHeight = 52;

/** Fills a sheet with rows of `chapterRowHeight`, opening a few above the current one. */
export function ChapterList<Chapter>({
  chapters,
  current,
  separator,
  renderItem,
}: {
  chapters: Chapter[];
  current: number;
  separator: ViewStyle & { height: number };
  renderItem: ListRenderItem<Chapter>;
}) {
  const { bottom } = useSafeAreaInsets();
  const [height, setHeight] = useState<number | null>(null);
  // A list that starts further down draws the rows above only after a scroll
  // event, which Android does not send when all rows fit. Separators are left
  // out, so that rounding never makes a list that fits count as longer.
  const scrolls =
    height !== null && chapters.length * chapterRowHeight + bottom > height;

  return (
    <View
      style={styles.list}
      onLayout={(event) => setHeight(event.nativeEvent.layout.height)}
    >
      {height !== null && (
        <FlatList
          data={chapters}
          // Or a drag down moves Android's sheet instead of the list.
          nestedScrollEnabled
          contentContainerStyle={{ paddingBottom: bottom }}
          keyExtractor={(_, index) => String(index)}
          getItemLayout={(_, index) => ({
            length: chapterRowHeight,
            offset: (chapterRowHeight + separator.height) * index,
            index,
          })}
          initialScrollIndex={scrolls ? Math.max(0, current - 3) : 0}
          ItemSeparatorComponent={() => <View style={separator} />}
          renderItem={renderItem}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({ list: { flex: 1 } });
