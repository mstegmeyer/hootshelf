import { spineSize } from "@hootshelf/core";
import { type ReactNode, useEffect, useEffectEvent } from "react";
import { useTranslation } from "react-i18next";
import {
  Pressable,
  type StyleProp,
  StyleSheet,
  Text,
  type TextStyle,
  View,
} from "react-native";
import Animated, {
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withSequence,
  withSpring,
} from "react-native-reanimated";
import type { ShelfCopy } from "../../data/shelves.ts";
import { lightColors } from "../../theme.ts";
import { themed, useThemed } from "../../use-colors.ts";
import { coverPlace } from "../books/cover-place.ts";
import { openBook, rootPath } from "../shell/chosen-book.ts";
import { buttonSpring } from "../shell/form-controls.tsx";
import { useIsBeside } from "../shell/pane-width.tsx";
import { titleFont } from "../shell/title-font.ts";
import { gridBookLabel } from "./grid-book-text.ts";
import type { Finger } from "./lifted-spine.tsx";

/** How far a spine is pulled out when its book opens. */
const pulled = 16;
/** Until the book's page covers the shelf, where the spine is then put back. */
const coveredMs = 500;
/** What a row of spines takes: the highest one, and room to pull it out. */
export const spineRowHeight = 210 + pulled + 6;
/** What the title leaves free at both ends of the spine. */
const titleInset = 13;

/**
 * A copy in its place, seen from the back: always as a book of paper, which
 * is what can stand on a shelf. A lent one leaves a gap that says who has it.
 */
export function Spine({
  copy: { book, lent },
  shown,
  onLift,
  lifted: taken = false,
  onGone,
  onMove,
}: {
  copy: ShelfCopy;
  /** Whether its page shows beside the shelves. */
  shown: boolean;
  /** Held long enough to be carried elsewhere. */
  onLift: (finger: Finger) => void;
  /** Whether it is being carried, which leaves its place faint. */
  lifted?: boolean;
  /** Gone from the page while it was being carried. */
  onGone: () => void;
  onMove: () => void;
}) {
  const styles = useThemed(themedStyles);
  const { t } = useTranslation(["library", "places"]);
  const isBeside = useIsBeside();
  const still = useReducedMotion();
  const lift = useSharedValue(shown ? -pulled : 0);
  useEffect(() => {
    lift.set(withSpring(shown ? -pulled : 0, buttonSpring));
  }, [lift, shown]);
  const lifting = useAnimatedStyle(() => ({
    transform: [{ translateY: lift.get() }],
  }));

  const gone = useEffectEvent(onGone);
  useEffect(() => (taken ? () => gone() : undefined), [taken]);

  const size = spineSize(book);
  const open = () => {
    if (!isBeside && !still) {
      lift.set(
        withSequence(
          withSpring(-pulled, buttonSpring),
          withDelay(coveredMs, withSpring(0, buttonSpring)),
        ),
      );
    }
    openBook(rootPath.library, book.id);
  };
  // A lent one is not here to be moved.
  const move = lent ? undefined : onMove;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={gridBookLabel(
        { ...book, reading: null, ebook: false, audiobook: false },
        lent && { kind: "lent", name: lent.to, late: lent.late },
        t,
      )}
      accessibilityState={{ selected: shown }}
      onPress={open}
      onLongPress={
        move &&
        (({ nativeEvent }) =>
          onLift({
            id: nativeEvent.identifier,
            x: nativeEvent.pageX,
            y: nativeEvent.pageY,
          }))
      }
      delayLongPress={350}
      accessibilityActions={
        move && [{ name: "move", label: t("places:moveTo") }]
      }
      onAccessibilityAction={move}
      style={[styles.place, { width: size.width }, taken && styles.taken]}
    >
      {lent ? (
        <View style={[styles.gap, size]}>
          <View style={[styles.outline, lent.late && styles.lateOutline]} />
          <Turned
            {...size}
            style={[styles.borrower, lent.late && styles.lateBorrower]}
          >
            {t("shelves.hasIt", { name: lent.to })}
          </Turned>
        </View>
      ) : (
        <Animated.View style={lifting}>
          <SpineFace book={book} />
        </Animated.View>
      )}
    </Pressable>
  );
}

/** The back of a book, in its size. */
export function SpineFace({ book }: { book: ShelfCopy["book"] }) {
  const styles = useThemed(themedStyles);
  const size = spineSize(book);
  const { backgroundColor, color } = coverPlace(book.id, book.thumbnailUrl);
  return (
    <View style={[styles.spine, size, { backgroundColor }]}>
      <View style={[styles.bands, { borderColor: color }]} />
      <Turned {...size} style={[styles.title, { color }]}>
        {book.title}
      </Turned>
    </View>
  );
}

/** A line that runs down the spine. */
function Turned({
  width,
  height,
  style,
  children,
}: {
  width: number;
  height: number;
  style: StyleProp<TextStyle>;
  children: ReactNode;
}) {
  const length = height - 2 * titleInset;
  return (
    <View
      style={[
        shapes.turned,
        {
          width: length,
          height: width,
          left: (width - length) / 2,
          top: (height - width) / 2,
        },
      ]}
    >
      <Text numberOfLines={1} maxFontSizeMultiplier={1.3} style={style}>
        {children}
      </Text>
    </View>
  );
}

const shapes = StyleSheet.create({
  turned: {
    position: "absolute",
    alignItems: "center",
    justifyContent: "center",
    transform: [{ rotate: "90deg" }],
  },
});

const themedStyles = themed((colors) =>
  StyleSheet.create({
    place: { height: spineRowHeight, justifyContent: "flex-end" },
    spine: {
      borderTopLeftRadius: 2,
      borderTopRightRadius: 2,
      borderBottomLeftRadius: 1,
      borderBottomRightRadius: 1,
      // The dark page is nearly as dark as most cloths.
      borderWidth: colors === lightColors ? 0 : StyleSheet.hairlineWidth,
      borderColor: colors.control,
      // Round at both edges only: the title was chosen to be read on the
      // tone itself.
      experimental_backgroundImage:
        "linear-gradient(to right, rgba(0,0,0,0.26) 0%, rgba(255,255,255,0.14) 12%, rgba(255,255,255,0) 22%, rgba(0,0,0,0) 78%, rgba(0,0,0,0.18) 100%)",
    },
    bands: {
      position: "absolute",
      top: 8,
      bottom: 8,
      left: 0,
      right: 0,
      borderTopWidth: 2,
      borderBottomWidth: 2,
      opacity: 0.35,
    },
    title: { ...titleFont, fontSize: 12, lineHeight: 16 },
    taken: { opacity: 0.3 },
    gap: { overflow: "hidden" },
    // Open towards the plank. iOS draws dashes only on a border that is the
    // same on every side, so the lowest one is cut off instead.
    outline: {
      ...StyleSheet.absoluteFill,
      bottom: -3,
      borderWidth: 1.5,
      borderStyle: "dashed",
      borderRadius: 3,
      borderColor: colors.control,
    },
    lateOutline: { borderColor: colors.danger },
    borrower: {
      fontSize: 12,
      lineHeight: 16,
      fontWeight: "600",
      color: colors.inkMuted,
    },
    lateBorrower: { color: colors.danger },
  }),
);
