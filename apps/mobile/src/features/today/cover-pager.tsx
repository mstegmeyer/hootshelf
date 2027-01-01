import { useLayoutEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { StyleSheet, Text, View } from "react-native";
import Animated, {
  type SharedValue,
  useAnimatedReaction,
  useAnimatedScrollHandler,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
} from "react-native-reanimated";
import { scheduleOnRN } from "react-native-worklets";
import type { ReadingItem } from "../../data/reading.ts";
import { BookCover } from "../books/book-cover.tsx";
import { CoverLink } from "../shell/cover-link.tsx";
import { usePageSides } from "../shell/side-space.tsx";
import { pagerPlace } from "./pager-math.ts";

const coverWidth = 134;
const between = 14;
export const pagerStep = coverWidth + between;
/** More books than this have a number below them instead of dots. */
const mostDots = 8;

/**
 * The covers of what one reads, to be swiped through. `x` follows the scroll
 * position for the colour of the room behind them.
 */
export function CoverPager({
  items,
  index,
  moved,
  width,
  x,
  onIndex,
}: {
  items: ReadingItem[];
  index: number;
  /** Counts the changes of `index` that no finger made. */
  moved: number;
  width: number;
  x: SharedValue<number>;
  onIndex: (index: number) => void;
}) {
  const { t } = useTranslation("today");
  const scroll = useRef<Animated.ScrollView>(null);
  // The covers come from the edge of the screen, as the room behind them does.
  const sides = usePageSides();
  const beside = (width - coverWidth) / 2;
  const count = items.length;
  // Where it starts; later only the finger and the screen reader move it.
  const [start] = useState(index * pagerStep);

  // Only what the finger or a screen reader moves chooses a book.
  const byHand = useSharedValue(false);
  const isDragged = useSharedValue(false);
  const choose = (near: number) => {
    if (near !== index) onIndex(near);
  };
  const onScroll = useAnimatedScrollHandler({
    onBeginDrag: () => {
      byHand.value = true;
      isDragged.value = true;
    },
    onEndDrag: () => {
      isDragged.value = false;
    },
    // Whatever came or went during the swipe, the book in the middle counts.
    onMomentumEnd: (event) => {
      const { near } = pagerPlace(event.contentOffset.x, pagerStep, count);
      scheduleOnRN(choose, near);
    },
    onScroll: (event) => {
      x.value = event.contentOffset.x;
    },
  });
  useAnimatedReaction(
    () => pagerPlace(x.value, pagerStep, count).near,
    (near, before) => {
      if (byHand.value && before !== null && near !== before) {
        scheduleOnRN(choose, near);
      }
    },
    [count, choose],
  );

  // When books come or go, the one in the middle is put there without a move.
  const row = items.map((item) => item.id).join();
  const settle = () => {
    byHand.value = isDragged.value;
    x.value = index * pagerStep;
    scroll.current?.scrollTo({ x: index * pagerStep, animated: false });
  };
  // biome-ignore lint/correctness/useExhaustiveDependencies: a swipe has moved the pager already
  useLayoutEffect(settle, [row, moved]);

  const move = (by: number) => {
    const to = Math.min(count - 1, Math.max(0, index + by));
    byHand.value = true;
    scroll.current?.scrollTo({ x: to * pagerStep, animated: true });
  };
  const current = items[index];

  return (
    <View>
      <View
        accessible
        accessibilityRole="adjustable"
        accessibilityLabel={t("books")}
        accessibilityValue={{
          text: t("position", {
            title: current?.book.title,
            at: index + 1,
            count,
          }),
        }}
        accessibilityActions={[{ name: "increment" }, { name: "decrement" }]}
        onAccessibilityAction={({ nativeEvent }) =>
          move(nativeEvent.actionName === "increment" ? 1 : -1)
        }
      >
        <Animated.ScrollView
          ref={scroll}
          horizontal
          contentOffset={{ x: start, y: 0 }}
          snapToInterval={pagerStep}
          decelerationRate="fast"
          showsHorizontalScrollIndicator={false}
          contentInsetAdjustmentBehavior="never"
          style={{ marginLeft: -sides.left, marginRight: -sides.right }}
          onScroll={onScroll}
          // A row that grew is only now wide enough to be scrolled there.
          onContentSizeChange={() => {
            if (!byHand.value) settle();
          }}
          scrollEventThrottle={16}
          contentContainerStyle={[
            styles.covers,
            {
              paddingLeft: beside + sides.left,
              paddingRight: beside + sides.right,
            },
          ]}
        >
          {items.map((item, at) => (
            <Slide key={item.id} at={at} x={x}>
              {/* With a dozen books only those near the middle are drawn. */}
              {Math.abs(at - index) <= 2 && (
                <CoverLink tab="today" bookId={item.book.id}>
                  {(source) =>
                    source(
                      <BookCover
                        id={item.book.id}
                        title={item.book.title}
                        authors={item.book.authors}
                        thumbnailUrl={item.book.thumbnailUrl}
                        size="page"
                        width={coverWidth}
                      />,
                    )
                  }
                </CoverLink>
              )}
            </Slide>
          ))}
        </Animated.ScrollView>
      </View>
      {count > mostDots ? (
        <Text style={styles.number}>
          {t("count", { at: index + 1, count })}
        </Text>
      ) : (
        count > 1 && (
          <View
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
            style={styles.dots}
          >
            {items.map((item, at) => (
              <View
                key={item.id}
                style={[styles.dot, at === index && styles.here]}
              />
            ))}
          </View>
        )
      )}
    </View>
  );
}

function Slide({
  at,
  x,
  children,
}: {
  at: number;
  x: SharedValue<number>;
  children: React.ReactNode;
}) {
  const isReduced = useReducedMotion();
  const style = useAnimatedStyle(() => {
    const near = Math.max(0, 1 - Math.abs(at - x.value / pagerStep));
    return {
      opacity: 0.55 + 0.45 * near,
      transform: [{ scale: isReduced ? 1 : 0.8 + 0.2 * near }],
    };
  });
  return (
    <Animated.View style={[styles.slide, style]}>{children}</Animated.View>
  );
}

const styles = StyleSheet.create({
  covers: { gap: between, paddingTop: 6, paddingBottom: 12 },
  slide: {
    width: coverWidth,
    height: coverWidth * 1.5,
    justifyContent: "flex-end",
    transformOrigin: "50% 100%",
  },
  dots: {
    flexDirection: "row",
    justifyContent: "center",
    gap: 8,
    paddingBottom: 10,
  },
  dot: {
    width: 7,
    height: 7,
    borderRadius: 4,
    backgroundColor: "rgba(255, 255, 255, 0.42)",
  },
  here: { width: 18, backgroundColor: "#ffffff" },
  number: {
    paddingBottom: 8,
    textAlign: "center",
    fontSize: 14,
    lineHeight: 18,
    fontVariant: ["tabular-nums"],
    color: "rgba(255, 255, 255, 0.84)",
  },
});
