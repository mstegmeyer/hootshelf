import { useIsFocused } from "expo-router";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Pressable, StyleSheet, Text, View } from "react-native";
import Animated, {
  type AnimatedStyle,
  FadeInUp,
  useAnimatedStyle,
  useReducedMotion,
  withSpring,
  withTiming,
} from "react-native-reanimated";
import type { Finished } from "../../data/statistics.ts";
import { useFormat } from "../../format.ts";
import { lightColors } from "../../theme.ts";
import { themed, useThemed } from "../../use-colors.ts";
import { coverPlace } from "../books/cover-place.ts";
import { FormatSymbol } from "../books/format-symbol.tsx";
import { onSessionReset } from "../session/session.ts";
import { buttonSpring } from "../shell/form-controls.tsx";
import { pageMargin } from "../shell/layout.ts";
import {
  kindOf,
  type ReadKind,
  readsOfMonth,
  type YearSpine,
  yearShelf,
} from "./year-shelf-layout.ts";

export type FinishedRead = Finished["items"][number];
type BookSpine = YearSpine<FinishedRead>;

const shelfHeight = 150;
// An empty shelf needs no room for books, which would look like a hole.
const emptyHeight = 20;
// Above the stacks is room for the chosen one, which lifts.
const shelfTop = 6;
const plankHeight = 10;
const fade = { duration: 200 };
/** How many titles a screen reader hears of one month. */
const titlesRead = 10;

/** The reads that have stood on the shelf before an eye: only new ones drop in. */
const seen = new Set<string>();
onSessionReset(() => seen.clear());

/** What the shelf shows of `reads`, and which of them nobody has seen on it. */
const arrivalsOf = (reads: FinishedRead[], focused: boolean, round: number) => {
  const unseen = reads.filter((read) => !seen.has(read.readingId));
  return {
    source: reads,
    round,
    // Behind another tab they would drop in unseen, so they wait.
    reads: focused ? reads : reads.filter((read) => seen.has(read.readingId)),
    dropping: new Set(focused ? unseen.map((read) => read.readingId) : []),
    waiting: !focused && unseen.length > 0,
  };
};

function useArrivals(reads: FinishedRead[]) {
  const focused = useIsFocused();
  const [arrivals, setArrivals] = useState(() => arrivalsOf(reads, focused, 0));
  if (arrivals.source !== reads || (focused && arrivals.waiting)) {
    setArrivals(arrivalsOf(reads, focused, arrivals.round + 1));
  }
  useEffect(() => {
    for (const readingId of arrivals.dropping) seen.add(readingId);
  }, [arrivals]);
  return arrivals;
}

const useKindStyle = (chosen: ReadKind | null, kind: ReadKind) =>
  useAnimatedStyle(() => ({
    opacity: withTiming(chosen === null || chosen === kind ? 1 : 0.25, fade),
  }));

type KindStyles = Record<ReadKind, AnimatedStyle<{ opacity: number }>>;

/**
 * The books finished in a year, one stack per month. Each month is a button,
 * from 0, unless the whole shelf is empty. Choosing a month or a kind only
 * changes the opacity of whole stacks, so the spines stay as they were drawn.
 */
export function YearShelf({
  reads,
  month: chosenMonth,
  kind,
  onPressMonth,
}: {
  reads: FinishedRead[];
  month: number | null;
  kind: ReadKind | null;
  onPressMonth: (month: number) => void;
}) {
  const styles = useThemed(themedStyles);
  const { t } = useTranslation(["journal", "library"]);
  const format = useFormat();
  const arrivals = useArrivals(reads);
  const shelf = yearShelf(arrivals.reads, shelfHeight);
  const kindStyles: KindStyles = {
    print: useKindStyle(kind, "print"),
    ebook: useKindStyle(kind, "ebook"),
    audiobook: useKindStyle(kind, "audiobook"),
    none: useKindStyle(kind, "none"),
  };
  const empty = reads.length === 0;
  const stackHeight = empty ? emptyHeight : shelfHeight;

  const labelOf = (month: number) => {
    const name = format.month(month, "long");
    const books = readsOfMonth(reads, month);
    if (books.length === 0) return t("shelf.nothingIn", { month: name });
    const titles = books
      .slice(0, titlesRead)
      .map((read) =>
        read.format === "ebook" || read.format === "audiobook"
          ? `${read.book.title}, ${t(`library:format.${read.format}`)}`
          : read.book.title,
      );
    const more = books.length - titles.length;
    return `${name}: ${[
      ...titles,
      ...(more > 0 ? [t("shelf.more", { count: more })] : []),
    ].join(", ")}`;
  };

  return (
    <View
      style={styles.shelf}
      accessibilityElementsHidden={empty}
      importantForAccessibility={empty ? "no-hide-descendants" : "auto"}
    >
      <View style={[styles.plank, { top: shelfTop + stackHeight }]} />
      {shelf.map(({ month, spines }) => {
        const chosen = month === chosenMonth;
        return (
          <Pressable
            key={month}
            accessibilityRole="button"
            accessibilityLabel={labelOf(month)}
            accessibilityState={{ selected: chosen }}
            disabled={empty}
            onPress={() => onPressMonth(month)}
            style={styles.month}
          >
            <MonthStack
              spines={spines}
              height={stackHeight}
              dropping={arrivals.dropping}
              round={arrivals.round}
              delay={month * 30}
              chosen={chosen}
              faded={chosenMonth !== null && !chosen}
              kindStyles={kindStyles}
            />
            <Text
              maxFontSizeMultiplier={1.5}
              style={[styles.letter, chosen && styles.chosenLetter]}
            >
              {format.month(month, "narrow")}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

function MonthStack({
  spines,
  height,
  dropping,
  round,
  delay,
  chosen,
  faded,
  kindStyles,
}: {
  spines: BookSpine[];
  height: number;
  dropping: Set<string>;
  round: number;
  delay: number;
  chosen: boolean;
  faded: boolean;
  kindStyles: KindStyles;
}) {
  const still = useReducedMotion();
  const placed = useAnimatedStyle(() => ({
    opacity: withTiming(faded ? 0.42 : 1, fade),
    transform: [
      { translateY: withSpring(chosen && !still ? -5 : 0, buttonSpring) },
    ],
  }));
  const isNew = (spine: BookSpine) => dropping.has(spine.read.readingId);
  const arriving = spines.filter(isNew);
  return (
    <Animated.View pointerEvents="none" style={[{ height }, placed]}>
      <KindLayers
        spines={spines.filter((spine) => !isNew(spine))}
        kindStyles={kindStyles}
      />
      {arriving.length > 0 && (
        <Animated.View
          key={round}
          entering={FadeInUp.duration(360).delay(delay)}
          style={StyleSheet.absoluteFill}
        >
          <KindLayers spines={arriving} kindStyles={kindStyles} />
        </Animated.View>
      )}
    </Animated.View>
  );
}

/** One layer per kind, so that a whole kind fades as one. */
function KindLayers({
  spines,
  kindStyles,
}: {
  spines: BookSpine[];
  kindStyles: KindStyles;
}) {
  return [...new Set(spines.map(({ read }) => kindOf(read)))].map((kind) => (
    <Animated.View
      key={kind}
      style={[StyleSheet.absoluteFill, kindStyles[kind]]}
    >
      {spines
        .filter(({ read }) => kindOf(read) === kind)
        .map((spine) => (
          <Spine key={spine.read.readingId} {...spine} />
        ))}
    </Animated.View>
  ));
}

/** Under this a spine is too thin for anything but its colour. */
const shadedFrom = 8;
/** What the tablet's screen leaves free for the icon below it. */
const screenFoot = 22;
const screenInset = 3;

/** A book lying in its stack, seen from the back. Its size includes the gap above it. */
function Spine({ read, size, bottom, icon }: BookSpine) {
  const styles = useThemed(themedStyles);
  const { format, book } = read;
  const color = coverPlace(book.id, book.thumbnailUrl).backgroundColor;
  const height = size - 1;
  const place = { bottom, height };
  if (format === "ebook") {
    const foot = icon ? screenFoot : screenInset;
    return (
      <View style={[shapes.spine, styles.edge, styles.ebook, place]}>
        {height > foot + 2 * screenInset && (
          <View
            style={[shapes.screen, { bottom: foot, backgroundColor: color }]}
          />
        )}
        {icon && (
          <View style={shapes.tablet}>
            <FormatSymbol format="ebook" size={14} color={lightColors.white} />
          </View>
        )}
      </View>
    );
  }
  const heard = format === "audiobook";
  return (
    <View
      style={[
        shapes.spine,
        styles.edge,
        heard ? shapes.audiobook : shapes.print,
        place,
        { backgroundColor: color },
        height >= shadedFrom && (heard ? shapes.round : shapes.bound),
      ]}
    >
      {heard && icon && (
        <View style={shapes.disc}>
          <FormatSymbol format="audiobook" size={14} color={lightColors.ink} />
        </View>
      )}
    </View>
  );
}

const rounding =
  "linear-gradient(to bottom, rgba(255,255,255,0.22) 0%, rgba(255,255,255,0) 28%, rgba(0,0,0,0) 28%, rgba(0,0,0,0.22) 100%)";
const band = (side: "left" | "right") =>
  `linear-gradient(to ${side}, rgba(255,255,255,0) 4px, rgba(255,255,255,0.35) 4px, rgba(255,255,255,0.35) 5.5px, rgba(255,255,255,0) 5.5px)`;

const shapes = StyleSheet.create({
  spine: { position: "absolute", left: 0, right: 0, overflow: "hidden" },
  print: { borderRadius: 2 },
  audiobook: {
    borderTopLeftRadius: 10,
    borderTopRightRadius: 10,
    borderBottomLeftRadius: 4,
    borderBottomRightRadius: 4,
  },
  round: { experimental_backgroundImage: rounding },
  bound: {
    experimental_backgroundImage: `${band("left")}, ${band("right")}, ${rounding}`,
  },
  screen: {
    position: "absolute",
    top: screenInset,
    left: screenInset,
    right: screenInset,
    borderRadius: 3,
  },
  tablet: {
    position: "absolute",
    bottom: 5,
    left: 0,
    right: 0,
    alignItems: "center",
  },
  disc: {
    position: "absolute",
    bottom: 2,
    alignSelf: "center",
    width: 20,
    height: 20,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: lightColors.white,
  },
});

const themedStyles = themed((colors) =>
  StyleSheet.create({
    shelf: { flexDirection: "row", gap: 3, paddingTop: shelfTop },
    plank: {
      position: "absolute",
      left: -pageMargin,
      right: -pageMargin,
      height: plankHeight,
      experimental_backgroundImage: `linear-gradient(to bottom, ${colors.plank}, ${colors.plankShade})`,
    },
    month: { flex: 1, gap: plankHeight + 6 },
    letter: {
      fontSize: 13,
      lineHeight: 18,
      textAlign: "center",
      color: colors.inkMuted,
    },
    chosenLetter: { fontWeight: "700", color: colors.ink },
    // The dark page is nearly as dark as most cloths and the tablet.
    edge: {
      borderWidth: colors === lightColors ? 0 : StyleSheet.hairlineWidth,
      borderColor: colors.control,
    },
    ebook: { borderRadius: 5, backgroundColor: "#1a2320" },
  }),
);
