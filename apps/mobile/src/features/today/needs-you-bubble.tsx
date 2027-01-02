import { router, useIsFocused } from "expo-router";
import {
  type RefObject,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { useTranslation } from "react-i18next";
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
  type ViewInstance,
} from "react-native";
import Animated, {
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSpring,
  withTiming,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { scheduleOnRN } from "react-native-worklets";
import { activityCount } from "../../data/activity.ts";
import { byPerson } from "../../data/people.ts";
import { corners } from "../../theme.ts";
import { themed, useThemed } from "../../use-colors.ts";
import { useLocalData } from "../../use-local-data.ts";
import { LoansByPerson } from "../people/loans-by-person.tsx";
import { useKeptLoans, useOpenLoans } from "../people/open-loans.ts";
import { useCard } from "../shell/card.ts";
import { Chevron } from "../shell/chevron.tsx";
import { titleFont } from "../shell/title-font.ts";
import { useHeld } from "../sync/held.ts";
import { openActivity } from "../you/open-you.ts";

/** The bell on Today, out of which the bubble grows. */
export const bell: RefObject<ViewInstance | null> = { current: null };

/** How far the bubble keeps from the window's sides. */
const margin = 12;
const widest = 400;
const arrow = 18;
const arrowHeight = 10;
/** The bell's picture ends that much above the lower edge of its button. */
const belowBell = 6;

const growing = { mass: 1, stiffness: 420, damping: 30 };
const shrinking = { duration: 140 };

const goBack = () => router.back();

/**
 * The late loans and what else waits for a look, in a bubble at the bell. The
 * page behind it stays as it is. It closes after the last one.
 */
export function NeedsYouBubble() {
  const styles = useThemed(themedStyles);
  const { t } = useTranslation(["today", "common"]);
  const window = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const [tip, setTip] = useState<{ x: number; y: number }>();
  // biome-ignore lint/correctness/useExhaustiveDependencies: the bell moves when the window changes.
  useLayoutEffect(() => {
    const measure = () =>
      bell.current?.measureInWindow((x, y, width, height) =>
        setTip({ x: x + width / 2, y: y + height - belowBell }),
      );
    measure();
    // The page finds its place a moment after the window was turned or unfolded.
    const settled = setTimeout(measure, 500);
    return () => clearTimeout(settled);
  }, [window.width, window.height]);

  const isStill = useReducedMotion();
  const shown = useSharedValue(0);
  const isPlaced = tip !== undefined;
  useEffect(() => {
    if (isPlaced) shown.value = withSpring(1, growing);
  }, [isPlaced, shown]);
  const grown = useAnimatedStyle(() => ({
    opacity: Math.min(1, shown.value * 2),
    transform: [{ scale: isStill ? 1 : 0.2 + 0.8 * shown.value }],
  }));
  const isClosing = useRef(false);
  const close = () => {
    if (isClosing.current) return;
    isClosing.current = true;
    shown.value = withTiming(0, shrinking, () => {
      scheduleOnRN(goBack);
    });
  };

  const sides = {
    left: insets.left + margin,
    right: window.width - insets.right - margin,
  };
  const width = Math.min(widest, sides.right - sides.left);
  const x = tip?.x ?? 0;
  const left = Math.max(
    sides.left,
    Math.min(x - width / 2, sides.right - width),
  );
  const top = tip?.y ?? 0;
  return (
    <View
      style={styles.window}
      accessibilityViewIsModal
      onAccessibilityEscape={close}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t("common:form.close")}
        onPress={close}
        style={StyleSheet.absoluteFill}
      />
      {tip && (
        <Animated.View
          style={[
            styles.place,
            { left, top, width, transformOrigin: [x - left, 0, 0] },
            grown,
          ]}
        >
          <View
            style={[
              styles.bubble,
              {
                maxHeight:
                  window.height - top - arrowHeight - insets.bottom - margin,
              },
            ]}
          >
            <NeedsYou onDone={close} />
          </View>
          <View style={[styles.arrow, { left: x - left - arrow / 2 }]} />
        </Animated.View>
      )}
    </View>
  );
}

function NeedsYou({ onDone }: { onDone: () => void }) {
  const styles = useThemed(themedStyles);
  const card = useCard();
  const { t } = useTranslation("today");
  const kept = useKeptLoans("today").ids;
  const people = byPerson(
    useOpenLoans("today").filter(
      ({ loan, daysLate }) => daysLate > 0 || kept.includes(loan.id),
    ),
  );
  const { has } = useHeld();
  const count = useLocalData((db) => activityCount(db, has));
  const isDone = people.length === 0 && count === 0;
  const isFocused = useIsFocused();
  const latestDone = useRef(onDone);
  latestDone.current = onDone;
  useEffect(() => {
    if (isDone && isFocused) latestDone.current();
  }, [isDone, isFocused]);
  return (
    <ScrollView
      style={styles.scroll}
      contentContainerStyle={styles.content}
      alwaysBounceVertical={false}
    >
      <Text accessibilityRole="header" style={styles.title}>
        {t("needs.title")}
      </Text>
      <LoansByPerson people={people} box="today" />
      {count > 0 && (
        <Pressable
          accessibilityRole="button"
          onPress={() => {
            router.back();
            openActivity();
          }}
          style={({ pressed }) => [
            card,
            styles.activity,
            pressed && styles.pressed,
          ]}
        >
          <Text style={styles.text}>{t("needs.activity", { count })}</Text>
          <Chevron direction="right" />
        </Pressable>
      )}
    </ScrollView>
  );
}

const themedStyles = themed((colors) =>
  StyleSheet.create({
    window: { flex: 1 },
    place: { position: "absolute", paddingTop: arrowHeight },
    bubble: {
      borderRadius: corners.card,
      backgroundColor: colors.surface,
      // The thin edge sets it off from a dark page.
      boxShadow: `0 0 0 1px ${colors.border}, 0 6px 28px ${colors.shadow}4d`,
    },
    // A square on its corner, half of it on the bubble and over its edge.
    arrow: {
      position: "absolute",
      top: 4,
      width: arrow,
      height: arrow,
      borderRadius: 3,
      backgroundColor: colors.surface,
      transform: [{ rotate: "45deg" }],
    },
    scroll: { flexGrow: 0, borderRadius: corners.card },
    content: { gap: 12, padding: 16 },
    title: { ...titleFont, fontSize: 22, lineHeight: 28, color: colors.ink },
    activity: {
      minHeight: 54,
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: 12,
      paddingHorizontal: 16,
      paddingVertical: 12,
    },
    pressed: { opacity: 0.7 },
    text: { flexShrink: 1, fontSize: 16, lineHeight: 22, color: colors.ink },
  }),
);
