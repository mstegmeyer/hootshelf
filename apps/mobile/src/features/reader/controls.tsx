import { GlassView, isLiquidGlassAvailable } from "expo-glass-effect";
import type { ReactNode } from "react";
import { Children, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
  type ViewProps,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  chapterOnPage,
  hitChapter,
  pageAt,
  pagesLeftInChapter,
  percentAt,
} from "../../data/pages.ts";
import { useFormat } from "../../format.ts";
import { fonts } from "../../theme.ts";
import { largeTextScale, readableColumn } from "../shell/layout.ts";
import type { Palette } from "../shell/palette.ts";
import { ReaderSlider } from "../shell/slider.tsx";
import { PlatformSymbol, type SymbolName } from "../shell/symbol.tsx";
import { useSyncState } from "../sync/refresh.ts";
import { footerBottom, sideMargin } from "./footer-bottom.ts";
import { jumpInReader, type ReaderSession } from "./reader-session.ts";

const scrubPanelHeight = 112;

/**
 * System glass where it exists; elsewhere a plain view in the theme's own page
 * colour, opaque because nothing blurs what lies behind it. The glass carries
 * the palette's glass colour as a backing, because its tint alone leaves a
 * page's text readable through it.
 */
export function Glass({
  palette,
  style,
  children,
}: {
  palette: Palette;
  style: ViewProps["style"];
  children: ReactNode;
}) {
  if (isLiquidGlassAvailable()) {
    return (
      <GlassView
        glassEffectStyle="regular"
        colorScheme={palette.statusBar === "light" ? "dark" : "light"}
        tintColor={palette.glassTint}
        style={style}
      >
        <View
          pointerEvents="none"
          style={[
            StyleSheet.absoluteFill,
            {
              backgroundColor: palette.glass,
              borderRadius: StyleSheet.flatten(style)?.borderRadius,
            },
          ]}
        />
        {children}
      </GlassView>
    );
  }
  return (
    <View
      style={[
        style,
        {
          backgroundColor: palette.page,
          borderColor: palette.line,
          borderWidth: StyleSheet.hairlineWidth,
        },
      ]}
    >
      {children}
    </View>
  );
}

export function ScrubPanel({
  session,
  palette,
  bookmark,
  onHeight,
}: {
  session: ReaderSession;
  palette: Palette;
  /** The button that bookmarks the page, where the server keeps bookmarks. */
  bookmark?: { marked: boolean; disabled: boolean; onPress(): void } | null;
  onHeight(height: number): void;
}) {
  const { t } = useTranslation(["reader", "marks"]);
  const { number } = useFormat();
  const insets = useSafeAreaInsets();
  const [dragged, setDragged] = useState<number | null>(null);
  const giveUp = useRef<ReturnType<typeof setTimeout>>(undefined);
  const { place, shown, pageCount, chapters, title } = session;
  const arrivedAt = place?.fraction;
  // The thumb waits where it was let go until the jump has arrived, or it
  // would show the old place for the length of the page animation.
  useEffect(() => {
    if (arrivedAt !== undefined) setDragged(null);
  }, [arrivedAt]);
  useEffect(() => () => clearTimeout(giveUp.current), []);
  if (!place) return null;
  const f = dragged ?? place.fraction;

  const index = chapterOnPage(
    chapters,
    dragged === null ? place : { fraction: dragged },
    shown,
  );
  const name = index === null ? undefined : chapters[index]?.title;
  const chapter = (name && hitChapter(name, chapters, f)) || title;
  const percent = t("percent", {
    percent: number(percentAt(f, pageCount)),
  });
  const left =
    pageCount !== null && chapters.length > 0
      ? pagesLeftInChapter(chapters, f, pageCount)
      : null;

  return (
    <View
      style={[
        styles.scrubWrap,
        {
          bottom: insets.bottom + 8,
          left: sideMargin(16, insets.left),
          right: sideMargin(16, insets.right),
        },
      ]}
      pointerEvents="box-none"
      onLayout={(event) => onHeight(event.nativeEvent.layout.height)}
    >
      <Glass palette={palette} style={[styles.scrub, readableColumn]}>
        <View style={styles.scrubRow}>
          <Text
            numberOfLines={1}
            style={[styles.chapter, { color: palette.ink }]}
          >
            {chapter}
          </Text>
          <Text style={[styles.small, { color: palette.muted }]}>
            {percent}
          </Text>
        </View>
        <ReaderSlider
          value={f}
          min={0}
          max={1}
          label={t("position")}
          valueText={percent}
          palette={palette}
          onChange={(value) => {
            clearTimeout(giveUp.current);
            setDragged(value);
          }}
          onRelease={(value) => {
            setDragged(value);
            jumpInReader({ fraction: value });
            giveUp.current = setTimeout(() => setDragged(null), 2000);
          }}
        />
        <View style={styles.scrubFoot}>
          <View style={styles.scrubPages}>
            {pageCount !== null && (
              <View style={styles.scrubRow}>
                <Text style={[styles.small, { color: palette.muted }]}>
                  {t("pageLine", {
                    page: number(pageAt(f, pageCount)),
                    count: number(pageCount),
                  })}
                </Text>
                {left !== null && (
                  <Text style={[styles.small, { color: palette.muted }]}>
                    {t("leftInChapter", {
                      count: left,
                      formatted: number(left),
                    })}
                  </Text>
                )}
              </View>
            )}
          </View>
          {bookmark && (
            <ReaderButton
              label={
                bookmark.marked
                  ? t("marks:removeBookmark")
                  : t("marks:bookmarkPage")
              }
              palette={palette}
              symbol={bookmark.marked ? "bookmark.fill" : "bookmark"}
              disabled={bookmark.disabled}
              onPress={bookmark.onPress}
            />
          )}
        </View>
      </Glass>
    </View>
  );
}

/** A glass capsule with a text, for what the reader offers over the page. */
export function Capsule({
  label,
  palette,
  onPress,
}: {
  label: string;
  palette: Palette;
  onPress(): void;
}) {
  return (
    <Glass palette={palette} style={styles.back}>
      <Pressable
        accessibilityRole="button"
        onPress={onPress}
        style={({ pressed }) => [styles.backPress, pressed && styles.pressed]}
      >
        <Text style={[styles.backText, { color: palette.ink }]}>{label}</Text>
      </Pressable>
    </Glass>
  );
}

export function BackTo({
  session,
  palette,
}: {
  session: ReaderSession;
  palette: Palette;
}) {
  const { t } = useTranslation("reader");
  const { number } = useFormat();
  const { backTo, pageCount } = session;
  if (!backTo) return null;
  const label =
    pageCount === null
      ? t("backToPercent", { percent: number(percentAt(backTo.fraction)) })
      : t("backToPage", { page: number(pageAt(backTo.fraction, pageCount)) });
  return (
    <Capsule
      label={label}
      palette={palette}
      onPress={() => jumpInReader({ locator: backTo.locator }, false)}
    />
  );
}

/**
 * Centres the capsules over the page, above the footer or the scrub panel,
 * with the card below them.
 */
export function CapsuleRow({
  session,
  panelHeight,
  card,
  children,
}: {
  session: ReaderSession;
  /** The scrub panel's measured height, which large text makes taller; 0 before it was shown. */
  panelHeight: number;
  card?: ReactNode;
  children: ReactNode;
}) {
  const insets = useSafeAreaInsets();
  // The bookmark button makes the scrub panel taller.
  const usual = scrubPanelHeight + (useSyncState().marks ? 24 : 0);
  const panel = Math.max(usual, panelHeight);
  const bottom = session.controlsShown
    ? insets.bottom + 8 + panel + 12
    : footerBottom(insets.bottom) + 32;
  return (
    <View
      style={[
        styles.backWrap,
        {
          bottom,
          paddingLeft: sideMargin(16, insets.left),
          paddingRight: sideMargin(16, insets.right),
        },
      ]}
      pointerEvents="box-none"
    >
      <View style={styles.capsuleLine} pointerEvents="box-none">
        {children}
      </View>
      {card}
    </View>
  );
}

/** A round 44 pt button on glass: a symbol or a short text. */
export function ReaderButton({
  label,
  palette,
  onPress,
  symbol,
  text,
  disabled,
}: {
  label: string;
  palette: Palette;
  onPress(): void;
  disabled?: boolean;
  symbol?: SymbolName;
  text?: string;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        (pressed || disabled) && styles.pressed,
      ]}
    >
      {symbol ? (
        <PlatformSymbol
          name={symbol}
          color={palette.ink}
          size={process.env.EXPO_OS === "android" ? 24 : 20}
        />
      ) : (
        <Text style={[styles.text, { color: palette.ink }]}>{text}</Text>
      )}
    </Pressable>
  );
}

export function TopBar({
  title,
  palette,
  onClose,
  children,
}: {
  title: string;
  palette: Palette;
  onClose(): void;
  children?: ReactNode;
}) {
  const { t } = useTranslation("reader");
  const insets = useSafeAreaInsets();
  const largeText = useWindowDimensions().fontScale > largeTextScale;
  // Buttons that are not shown come as nothing, so an empty capsule is not drawn.
  const buttons = Children.toArray(children);
  return (
    <View
      style={[
        styles.bar,
        {
          top: insets.top + 8,
          left: sideMargin(16, insets.left),
          right: sideMargin(16, insets.right),
        },
      ]}
      pointerEvents="box-none"
    >
      <Glass palette={palette} style={styles.round}>
        <ReaderButton
          label={t("close")}
          palette={palette}
          symbol="chevron.backward"
          onPress={onClose}
        />
      </Glass>
      <View style={styles.titleSlot} pointerEvents="none">
        {!largeText && (
          <Glass palette={palette} style={styles.titlePill}>
            <Text
              numberOfLines={1}
              style={[styles.title, { color: palette.ink }]}
            >
              {title}
            </Text>
          </Glass>
        )}
      </View>
      {buttons.length > 0 ? (
        <Glass palette={palette} style={styles.capsule}>
          {buttons}
        </Glass>
      ) : (
        <View style={styles.spacer} />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    position: "absolute",
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  round: {
    width: 44,
    height: 44,
    borderRadius: 22,
  },
  capsule: {
    minHeight: 44,
    minWidth: 44,
    borderRadius: 22,
    flexDirection: "row",
    alignItems: "center",
  },
  spacer: { width: 44 },
  titleSlot: { flex: 1, alignItems: "center" },
  titlePill: {
    maxWidth: "100%",
    minHeight: 36,
    borderRadius: 18,
    paddingHorizontal: 16,
    justifyContent: "center",
  },
  title: {
    textAlign: "center",
    fontFamily: fonts.title,
    fontSize: 15,
  },
  button: {
    width: 44,
    height: 44,
    alignItems: "center",
    justifyContent: "center",
  },
  pressed: { opacity: 0.5 },
  text: { fontSize: 17, fontWeight: "600" },
  scrubWrap: { position: "absolute" },
  scrub: {
    minHeight: scrubPanelHeight,
    borderRadius: 18,
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 10,
  },
  scrubRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "baseline",
    flexWrap: "wrap",
    columnGap: 12,
  },
  scrubFoot: { flexDirection: "row", alignItems: "center", gap: 8 },
  scrubPages: { flex: 1 },
  chapter: { flex: 1, fontSize: 15, fontWeight: "600" },
  small: { fontSize: 13, fontVariant: ["tabular-nums"] },
  backWrap: {
    position: "absolute",
    left: 0,
    right: 0,
    gap: 8,
  },
  capsuleLine: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "center",
    gap: 8,
  },
  back: { minHeight: 36, borderRadius: 18, flexShrink: 1 },
  backPress: {
    minHeight: 36,
    paddingHorizontal: 16,
    paddingVertical: 8,
    justifyContent: "center",
  },
  backText: { fontSize: 14, fontWeight: "600", textAlign: "center" },
});
