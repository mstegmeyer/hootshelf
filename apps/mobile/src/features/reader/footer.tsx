import { useTranslation } from "react-i18next";
import { StyleSheet, Text } from "react-native";
import Animated, { FadeIn, FadeOut } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { pagesLeftInChapter, percentAt, shownPages } from "../../data/pages.ts";
import { useFormat } from "../../format.ts";
import type { Palette } from "../shell/palette.ts";
import { footerBottom, sideMargin } from "./footer-bottom.ts";
import type { ReaderSession } from "./reader-session.ts";

export function ReaderFooter({
  session,
  palette,
}: {
  session: ReaderSession;
  palette: Palette;
}) {
  const { t } = useTranslation("reader");
  const { number } = useFormat();
  const insets = useSafeAreaInsets();
  const { place, range, pageCount, columns, chapters } = session;
  if (!place) return null;
  const f = place.fraction;

  const left =
    pageCount !== null && chapters.length > 0
      ? pagesLeftInChapter(chapters, f, pageCount)
      : null;
  let right: string;
  if (pageCount === null) {
    right = t("percent", { percent: number(percentAt(f)) });
  } else {
    const { first, last } = shownPages(
      { start: f, end: place.epub?.end ?? range?.end ?? f },
      pageCount,
      columns,
    );
    right =
      last > first
        ? t("pagesOf", {
            first: number(first),
            last: number(last),
            count: number(pageCount),
          })
        : t("pageOf", { page: number(first), count: number(pageCount) });
  }

  return (
    <Animated.View
      entering={FadeIn.duration(150)}
      exiting={FadeOut.duration(150)}
      pointerEvents="none"
      style={[
        styles.row,
        {
          bottom: footerBottom(insets.bottom),
          left: sideMargin(24, insets.left),
          right: sideMargin(24, insets.right),
        },
      ]}
    >
      <Text
        numberOfLines={1}
        style={[styles.text, styles.left, { color: palette.muted }]}
      >
        {left === null
          ? ""
          : t("pagesLeft", { count: left, formatted: number(left) })}
      </Text>
      <Text
        numberOfLines={1}
        style={[styles.text, styles.right, { color: palette.muted }]}
      >
        {right}
      </Text>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  row: {
    position: "absolute",
    flexDirection: "row",
    justifyContent: "space-between",
    gap: 12,
  },
  left: { flexShrink: 1 },
  right: { flexShrink: 0 },
  text: { fontSize: 13, fontVariant: ["tabular-nums"] },
});
