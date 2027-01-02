import type { FlashListRef } from "@shopify/flash-list";
import { useHeaderHeight } from "expo-router/react-navigation";
import { type RefObject, useEffect, useState } from "react";
import { useReducedMotion } from "react-native-reanimated";
import type { LibraryItem } from "../../data/library.ts";

/**
 * While the filter sheet covers most of the Library, this keeps the first
 * books in the strip above it, and then shows the top of the list again with
 * the chips of what was chosen. It draws nothing.
 */
export function BooksAboveSheet({
  list,
}: {
  list: RefObject<FlashListRef<LibraryItem> | null>;
}) {
  const headerHeight = useHeaderHeight();
  // iOS lays the list under the header, which gets lower when the list moves.
  const bar = process.env.EXPO_OS === "ios" ? headerHeight : 0;
  const [barAtFirst] = useState(bar);
  const animated = !useReducedMotion();

  useEffect(() => {
    list.current?.scrollToOffset({
      offset: -bar,
      skipFirstItemOffset: false,
      animated,
    });
  }, [list, bar, animated]);

  useEffect(
    () => () => list.current?.scrollToOffset({ offset: -barAtFirst, animated }),
    [list, barAtFirst, animated],
  );
  return null;
}
