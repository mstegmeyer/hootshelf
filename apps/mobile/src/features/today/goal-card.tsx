import type { GoalTarget } from "@hootshelf/core";
import { formatGoalProgress } from "@hootshelf/locales/goal-text";
import { router } from "expo-router";
import { useTranslation } from "react-i18next";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { statistics } from "../../data/statistics.ts";
import { useFormat } from "../../format.ts";
import { themed, useThemed } from "../../use-colors.ts";
import { useLocalData } from "../../use-local-data.ts";
import { useToday } from "../../use-today.ts";
import { GoalRing } from "../journal/goals.tsx";
import { useSession } from "../session/session.ts";
import { useCard } from "../shell/card.ts";
import { titleFont } from "../shell/title-font.ts";
import type { GoalKind } from "../statistics/goal-steps.ts";

type Goal = { kind: GoalKind; item: GoalTarget };

const share = ({ item }: Goal) => item.current / item.target;

/** How far this year's goal is, of two the one that is further behind. */
export function GoalCard() {
  const styles = useThemed(themedStyles);
  const card = useCard();
  const { t } = useTranslation("today");
  const { t: tStatistics } = useTranslation("statistics");
  const format = useFormat();
  const userId = useSession().user?.id;
  const today = useToday();
  const year = Number(today.slice(0, 4));
  const goal = useLocalData((db) => statistics(db, userId, year, today))?.goal;
  const goals: Goal[] = (["pages", "books"] as const).flatMap((kind) => {
    const item = goal?.[kind];
    return item ? [{ kind, item }] : [];
  });
  const [shown, other] = goals.sort((a, b) => share(a) - share(b));
  if (!shown) return null;

  const { kind, item } = shown;
  const { current, target } = item;
  const isReached = current >= target;
  const left = target - current;
  const heading = isReached
    ? t("goal.reached")
    : t(kind === "pages" ? "goal.pagesLeft" : "goal.booksLeft", {
        count: left,
        value: format.number(left),
      });
  const amounts = {
    current: format.number(current),
    target: format.number(target),
    value: format.number(current),
    over: format.number(-left),
  };
  const words = isReached
    ? t(
        left === 0
          ? kind === "pages"
            ? "goal.pagesEven"
            : "goal.booksEven"
          : kind === "pages"
            ? "goal.pagesOver"
            : "goal.booksOver",
        amounts,
      )
    : [today.endsWith("-12-31") && t("goal.lastDay"), t("goal.read", amounts)]
        .filter(Boolean)
        .join(" ");
  const second =
    other &&
    formatGoalProgress(other.kind, other.item, tStatistics, format.number);

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={[heading, words, second].filter(Boolean).join(", ")}
      onPress={() =>
        router.push({
          pathname: "/reading-goal",
          params: { year: String(year) },
        })
      }
      style={({ pressed }) => [card, styles.card, pressed && styles.pressed]}
    >
      <GoalRing
        share={Math.min(1, current / target)}
        isReached={isReached}
        isOver={false}
      />
      <View style={styles.words}>
        <Text style={styles.title}>{heading}</Text>
        <Text style={styles.text}>{words}</Text>
        {second && <Text style={styles.text}>{second}</Text>}
      </View>
    </Pressable>
  );
}

const themedStyles = themed((colors) =>
  StyleSheet.create({
    card: {
      flexDirection: "row",
      alignItems: "center",
      gap: 14,
      padding: 14,
    },
    pressed: { opacity: 0.7 },
    words: { flex: 1, gap: 2 },
    title: { ...titleFont, fontSize: 18, lineHeight: 24, color: colors.ink },
    text: {
      fontSize: 15,
      lineHeight: 21,
      fontVariant: ["tabular-nums"],
      color: colors.inkMuted,
    },
  }),
);
