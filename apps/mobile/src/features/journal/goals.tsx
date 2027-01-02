import { type GoalTarget, isTooEarlyToBeBehind } from "@hootshelf/core";
import {
  formatGoalPace,
  formatGoalProgress,
} from "@hootshelf/locales/goal-text";
import { router } from "expo-router";
import { useEffect } from "react";
import { useTranslation } from "react-i18next";
import {
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from "react-native";
import { Easing, useSharedValue, withTiming } from "react-native-reanimated";
import type { Statistics } from "../../data/statistics.ts";
import { useFormat } from "../../format.ts";
import { themed, useColors, useThemed } from "../../use-colors.ts";
import { useCard } from "../shell/card.ts";
import { TextButton } from "../shell/form-controls.tsx";
import { largeTextScale } from "../shell/layout.ts";
import { Arc } from "../shell/ring.tsx";
import { PlatformSymbol } from "../shell/symbol.tsx";
import { titleFont } from "../shell/title-font.ts";
import type { GoalKind } from "../statistics/goal-steps.ts";
import { JournalSection } from "./journal-section.tsx";

const openGoal = (year: number) =>
  router.push({ pathname: "/reading-goal", params: { year: String(year) } });

const isRunningYear = (year: number, today: string) =>
  year === Number(today.slice(0, 4));

/** What one set out to read in a year and how far that is, or everybody's in the household's year. */
export function Goals({
  stats,
  year,
  today,
  isHousehold,
  isSelf,
}: {
  stats: Statistics;
  year: number;
  today: string;
  isHousehold: boolean;
  isSelf: boolean;
}) {
  const styles = useThemed(themedStyles);
  const { t } = useTranslation("journal");
  const isRunning = isRunningYear(year, today);
  const { goal, memberGoals } = stats;

  if (isHousehold) {
    if (memberGoals.length === 0) return null;
    return (
      <JournalSection title={t("goals.title")}>
        {memberGoals.map(({ user, ...goal }) => (
          <View key={user.id} style={styles.member}>
            <Text style={styles.name}>{user.name}</Text>
            <GoalCards goal={goal} year={year} today={today} />
          </View>
        ))}
      </JournalSection>
    );
  }
  if (!goal && !isSelf) return null;
  const isDecember = today.slice(5, 7) === "12";
  return (
    <JournalSection title={t("goals.title")}>
      {goal ? (
        <GoalCards
          goal={goal}
          year={year}
          today={today}
          onPress={isSelf ? () => openGoal(year) : undefined}
        />
      ) : (
        <FirstGoal year={year} />
      )}
      {isSelf && isRunning && isDecember && (
        <View style={styles.plan}>
          <TextButton
            label={t("goals.plan", { year: year + 1 })}
            onPress={() => openGoal(year + 1)}
          />
        </View>
      )}
    </JournalSection>
  );
}

function FirstGoal({ year }: { year: number }) {
  const styles = useThemed(themedStyles);
  const card = useCard();
  const colors = useColors();
  const { t } = useTranslation("journal");
  return (
    <Pressable
      accessibilityRole="button"
      onPress={() => openGoal(year)}
      style={({ pressed }) => [styles.first, card, pressed && styles.pressed]}
    >
      <PlatformSymbol name="target" size={22} color={colors.accent} contain />
      <Text style={styles.firstText}>{t("goals.set", { year })}</Text>
    </Pressable>
  );
}

function GoalCards({
  goal,
  year,
  today,
  onPress,
}: {
  goal: { books: GoalTarget | null; pages: GoalTarget | null };
  year: number;
  today: string;
  onPress?: () => void;
}) {
  return (
    <View style={shapes.cards}>
      {goal.books && (
        <GoalCard
          kind="books"
          item={goal.books}
          year={year}
          today={today}
          onPress={onPress}
        />
      )}
      {goal.pages && (
        <GoalCard
          kind="pages"
          item={goal.pages}
          year={year}
          today={today}
          onPress={onPress}
        />
      )}
    </View>
  );
}

function GoalCard({
  kind,
  item,
  year,
  today,
  onPress,
}: {
  kind: GoalKind;
  item: GoalTarget;
  year: number;
  today: string;
  onPress?: () => void;
}) {
  const styles = useThemed(themedStyles);
  const card = useCard();
  const { t } = useTranslation(["journal", "statistics"]);
  const { t: tStatistics } = useTranslation("statistics");
  const format = useFormat();
  const isLarge = useWindowDimensions().fontScale > largeTextScale;
  const { current, target, pace } = item;
  const isReached = pace.status === "reached";

  const amount = { count: current, value: format.number(current) };
  const pacing = isTooEarlyToBeBehind(pace, year, today)
    ? null
    : formatGoalPace(kind, pace, tStatistics, format.number);
  const [title, ...lines] = isRunningYear(year, today)
    ? [
        kind === "books"
          ? t("books", amount)
          : t("statistics:read.pages", amount),
        isReached
          ? t("goals.reached", { value: format.number(target) })
          : t("goals.toGo", { value: format.number(target - current) }),
        ...(isReached || !pacing ? [] : [pacing]),
      ]
    : [
        formatGoalProgress(kind, item, tStatistics, format.number),
        ...(pacing ? [pacing] : []),
      ];

  const label = [title, ...lines].join(", ");
  const style = [styles.card, card, isLarge && styles.wide];
  const content = (
    <>
      <GoalRing
        share={Math.min(1, current / target)}
        isReached={isReached}
        isOver={pace.status === "missed"}
      />
      <View>
        <Text style={styles.title}>{title}</Text>
        {lines.map((line) => (
          <Text key={line} style={styles.text}>
            {line}
          </Text>
        ))}
      </View>
    </>
  );
  if (!onPress) {
    return (
      <View accessible accessibilityLabel={label} style={style}>
        {content}
      </View>
    );
  }
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={({ pressed }) => [style, pressed && styles.pressed]}
    >
      {content}
    </Pressable>
  );
}

const ringSize = 54;
const ringLine = 5;
const filling = { duration: 900, easing: Easing.out(Easing.cubic) };

export function GoalRing({
  share,
  isReached,
  isOver,
}: {
  share: number;
  isReached: boolean;
  /** The year went by without reaching it. */
  isOver: boolean;
}) {
  const colors = useColors();
  const color = isReached
    ? colors.accent
    : isOver
      ? colors.control
      : colors.lent;
  const filled = useSharedValue(0);
  useEffect(() => {
    filled.value = withTiming(share, filling);
  }, [share, filled]);
  return (
    <View style={shapes.ring}>
      <View style={[shapes.track, { borderColor: color }]} />
      <Arc share={filled} color={color} size={ringSize} line={ringLine} />
      {isReached && (
        <PlatformSymbol name="checkmark" size={22} color={color} contain />
      )}
    </View>
  );
}

const shapes = StyleSheet.create({
  cards: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  ring: {
    width: ringSize,
    height: ringSize,
    alignItems: "center",
    justifyContent: "center",
  },
  track: {
    ...StyleSheet.absoluteFill,
    borderRadius: ringSize / 2,
    borderWidth: ringLine,
    opacity: 0.18,
  },
});

const themedStyles = themed((colors) =>
  StyleSheet.create({
    member: { gap: 8 },
    name: {
      fontSize: 16,
      lineHeight: 21,
      fontWeight: "600",
      color: colors.ink,
    },
    first: {
      minHeight: 54,
      flexDirection: "row",
      alignItems: "center",
      gap: 12,
      paddingHorizontal: 16,
      paddingVertical: 12,
    },
    firstText: {
      flexShrink: 1,
      fontSize: 16,
      lineHeight: 22,
      fontWeight: "600",
      color: colors.accent,
    },
    card: { flexGrow: 1, flexShrink: 1, flexBasis: 140, gap: 10, padding: 14 },
    wide: { flexBasis: "100%" },
    title: {
      ...titleFont,
      fontSize: 20,
      lineHeight: 26,
      fontVariant: ["tabular-nums"],
      color: colors.ink,
    },
    text: {
      fontSize: 15,
      lineHeight: 21,
      fontVariant: ["tabular-nums"],
      color: colors.inkMuted,
    },
    plan: { alignItems: "flex-start" },
    pressed: { opacity: 0.7 },
  }),
);
