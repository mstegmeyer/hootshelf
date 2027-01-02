import { Link, useNavigation } from "expo-router";
import { type ReactElement, type ReactNode, useState } from "react";
import {
  Platform,
  Pressable,
  type PressableProps,
  type StyleProp,
  StyleSheet,
  type ViewStyle,
} from "react-native";
import { useReducedMotion } from "react-native-reanimated";
import { bookHref } from "../books/book-href.ts";
import {
  type BookTab,
  isPaneShown,
  openBook,
  rootPath,
} from "./chosen-book.ts";
import { coverPress, zoomsCover } from "./cover-zoom.ts";
import { openFromPage } from "./open-from-page.ts";
import { useIsBeside } from "./pane-width.tsx";

/**
 * Something pressable with a book's cover, which opens the book. The cover that
 * `children` puts through `source` grows into the page where `zoomsCover`
 * allows.
 *
 * The pressed look is a state, not a style function: a link hands its props on
 * and merges `style` as an object, which loses a function.
 */
export function CoverLink({
  tab,
  bookId,
  fromPage = false,
  zoom = true,
  role = "button",
  style,
  pressedStyle,
  children,
  ...props
}: Omit<PressableProps, "children" | "style" | "onPress"> & {
  tab: BookTab;
  bookId: string;
  /** On a page above the tab's list: see `openFromPage`. */
  fromPage?: boolean;
  /** False where the book opens as the system opens a page. */
  zoom?: boolean;
  style?: StyleProp<ViewStyle>;
  pressedStyle?: ViewStyle;
  children: (source: (cover: ReactElement) => ReactElement) => ReactNode;
}) {
  const navigation = useNavigation();
  const isStill = useReducedMotion();
  const isBeside = useIsBeside();
  const [isPressed, setPressed] = useState(false);
  // Find has no pane.
  const hasPane = () => tab !== "find" && isPaneShown();
  const open = () =>
    fromPage ? openFromPage(tab, bookId) : openBook(rootPath[tab], bookId);
  const zooms =
    zoom &&
    zoomsCover({
      os: Platform.OS,
      version: Platform.Version,
      isStill,
      // A page above the list is not told that there is a pane.
      isBeside: isBeside || hasPane(),
    });

  const pressable = (
    <Pressable
      {...props}
      // A link would call itself one.
      role={role}
      onPress={zooms ? undefined : open}
      onPressIn={() => setPressed(true)}
      onPressOut={() => setPressed(false)}
      style={StyleSheet.flatten([style, isPressed && pressedStyle])}
    >
      {children((cover) =>
        zooms ? <Link.AppleZoom>{cover}</Link.AppleZoom> : cover,
      )}
    </Pressable>
  );
  if (!zooms) return pressable;

  return (
    <Link
      href={bookHref(rootPath[tab], bookId)}
      // As `openBook` does.
      push
      asChild
      onPress={(event) => {
        const what = coverPress({
          isFocused: navigation.isFocused(),
          hasPane: hasPane(),
        });
        if (what === "follow") return;
        event.preventDefault();
        if (what === "beside") open();
      }}
    >
      {pressable}
    </Link>
  );
}
