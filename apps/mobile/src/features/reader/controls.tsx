import { GlassView, isLiquidGlassAvailable } from "expo-glass-effect";
import { Image } from "expo-image";
import { type AndroidSymbol, SymbolView } from "expo-symbols";
import type { ReactNode } from "react";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  Pressable,
  StyleSheet,
  Text,
  View,
  type ViewProps,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  chapterAt,
  pageAt,
  pagesLeftInChapter,
  percentAt,
} from "../../data/pages.ts";
import { useFormat } from "../../format.ts";
import { fonts } from "../../theme.ts";
import { readableColumn } from "../shell/layout.ts";
import { footerBottom, sideMargin } from "./footer-bottom.ts";
import type { Palette } from "./palette.ts";
import { jumpInReader, type ReaderSession } from "./reader-session.ts";
import { ReaderSlider } from "./slider.tsx";

const scrubPanelHeight = 112;

const androidSymbols: Record<string, AndroidSymbol> = {
  "chevron.backward": "arrow_back",
  xmark: "close",
  "list.bullet": "toc",
  magnifyingglass: "search",
  checkmark: "check",
  ellipsis: "more_vert",
};

/** An SF Symbol on iOS, the matching Material symbol on Android. */
export function ReaderSymbol({
  name,
  color,
  size,
}: {
  name: string;
  color: string;
  size: number;
}) {
  if (process.env.EXPO_OS !== "android") {
    return (
      <Image
        source={`sf:${name}`}
        tintColor={color}
        style={{ width: size, height: size }}
      />
    );
  }
  const symbol = androidSymbols[name];
  if (!symbol) return null;
  return (
    <SymbolView name={{ android: symbol }} size={size} tintColor={color} />
  );
}

/**
 * System glass where it exists; elsewhere a plain view in the palette's glass
 * colour. The glass also carries that colour as a backing, because its tint
 * alone leaves a page's text readable through it.
 */
function Glass({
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
          backgroundColor: palette.glass,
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
}: {
  session: ReaderSession;
  palette: Palette;
}) {
  const { t } = useTranslation("reader");
  const { number } = useFormat();
  const insets = useSafeAreaInsets();
  const [dragged, setDragged] = useState<number | null>(null);
  const giveUp = useRef<ReturnType<typeof setTimeout>>(undefined);
  const { place, pageCount, chapters, title } = session;
  const arrivedAt = place?.fraction;
  // The thumb waits where it was let go until the jump has arrived, or it
  // would show the old place for the length of the page animation.
  useEffect(() => {
    if (arrivedAt !== undefined) setDragged(null);
  }, [arrivedAt]);
  useEffect(() => () => clearTimeout(giveUp.current), []);
  if (!place) return null;
  const f = dragged ?? place.fraction;

  const index = chapterAt(chapters, f);
  const chapter = index === null ? title : (chapters[index]?.title ?? title);
  const percent = t("percent", { percent: number(percentAt(f)) });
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
                {t("leftInChapter", { count: left, formatted: number(left) })}
              </Text>
            )}
          </View>
        )}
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

/** Centres the capsules over the page, above the footer or the scrub panel. */
export function CapsuleRow({
  session,
  children,
}: {
  session: ReaderSession;
  children: ReactNode;
}) {
  const insets = useSafeAreaInsets();
  const bottom = session.controlsShown
    ? insets.bottom + 8 + scrubPanelHeight + 12
    : footerBottom(insets.bottom) + 32;
  return (
    <View style={[styles.backWrap, { bottom }]} pointerEvents="box-none">
      {children}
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
}: {
  label: string;
  palette: Palette;
  onPress(): void;
  symbol?: string;
  text?: string;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={({ pressed }) => [styles.button, pressed && styles.pressed]}
    >
      {symbol ? (
        <ReaderSymbol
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
        <Glass palette={palette} style={styles.titlePill}>
          <Text
            numberOfLines={1}
            style={[styles.title, { color: palette.ink }]}
          >
            {title}
          </Text>
        </Glass>
      </View>
      {children ? (
        <Glass palette={palette} style={styles.capsule}>
          {children}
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
    height: 44,
    minWidth: 44,
    borderRadius: 22,
    flexDirection: "row",
    alignItems: "center",
  },
  spacer: { width: 44 },
  titleSlot: { flex: 1, alignItems: "center" },
  titlePill: {
    maxWidth: "100%",
    height: 36,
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
    gap: 12,
  },
  chapter: { flex: 1, fontSize: 15, fontWeight: "600" },
  small: { fontSize: 13, fontVariant: ["tabular-nums"] },
  backWrap: {
    position: "absolute",
    left: 0,
    right: 0,
    flexDirection: "row",
    justifyContent: "center",
    gap: 8,
  },
  back: { height: 36, borderRadius: 18 },
  backPress: { height: 36, paddingHorizontal: 16, justifyContent: "center" },
  backText: { fontSize: 14, fontWeight: "600" },
});
