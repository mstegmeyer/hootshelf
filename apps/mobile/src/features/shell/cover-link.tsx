import { Link } from "expo-router";
import type { ReactElement } from "react";
import { Platform } from "react-native";
import { useReducedMotion } from "react-native-reanimated";
import { bookHref } from "../books/book-href.ts";
import { type BookTab, openBook, rootPath } from "./chosen-book.ts";
import { zoomsCover } from "./cover-zoom.ts";
import { useIsBeside } from "./pane-width.tsx";

/**
 * Opens a book from its cover, which grows into the page where `zoomsCover`
 * allows. `children` draws the pressable: it takes `onPress` as it comes (a
 * link brings its own), and puts its cover through `source`.
 *
 * A link hands its props on to the pressable and merges `style` as an object,
 * which loses a style that is a function: do not give it one.
 */
export function CoverLink({
  tab,
  bookId,
  children,
}: {
  tab: BookTab;
  bookId: string;
  children: (
    onPress: (() => void) | undefined,
    source: (cover: ReactElement) => ReactElement,
  ) => ReactElement;
}) {
  const isStill = useReducedMotion();
  const isBeside = useIsBeside();
  const zooms = zoomsCover({
    os: Platform.OS,
    version: Platform.Version,
    isStill,
    isBeside,
  });

  if (!zooms) {
    return children(
      () => openBook(rootPath[tab], bookId),
      (cover) => cover,
    );
  }
  return (
    // Pushed, as `openBook` does.
    <Link href={bookHref(rootPath[tab], bookId)} push asChild>
      {children(undefined, (cover) => (
        <Link.AppleZoom>{cover}</Link.AppleZoom>
      ))}
    </Link>
  );
}
