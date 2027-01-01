import { useEffect, useRef } from "react";
import type { FlatList } from "react-native";

/**
 * For a row that scrolls sideways: another search shows its first match again.
 * Android keeps the old offset even past the end of a shorter list.
 */
export function useSearchStart<T>(search: string) {
  const row = useRef<FlatList<T>>(null);
  // biome-ignore lint/correctness/useExhaustiveDependencies: runs for every new search
  useEffect(() => {
    row.current?.scrollToOffset({ offset: 0, animated: false });
  }, [search]);
  return row;
}
