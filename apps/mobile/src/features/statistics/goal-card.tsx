import type { GoalPace, GoalTarget } from "@hootshelf/core";
import {
  formatGoalPace,
  formatGoalPlan,
  formatGoalProgress,
  goalActualPercent,
  goalPercent,
} from "@hootshelf/locales/goal-text";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useFormat } from "../../format.ts";
import { themed, useColors, useThemed } from "../../use-colors.ts";
import { useCard } from "../shell/card.ts";
import { PlatformSymbol, type SymbolName } from "../shell/symbol.tsx";

export type GoalProgressData = {
  books: GoalTarget | null;
  pages: GoalTarget | null;
};

export type MemberGoalData = GoalProgressData & {
  user: { id: string; name: string };
};

export function paceSymbol(status: GoalPace["status"]): SymbolName | null {
  switch (status) {
    case "reached":
      return "checkmark.circle.fill";
    case "ahead":
      return "arrow.up.right";
    case "on_track":
      return "timer";
    case "behind":
    case "missed":
      return "exclamationmark.triangle.fill";
    case "upcoming":
      return null;
  }
}

function Card({
  title,
  action,
  children,
}: {
  title: string;
  action?: ReactNode;
  children: ReactNode;
}) {
  const styles = useThemed(themedStyles);
  return (
    <View style={[styles.card, useCard()]}>
      <View style={styles.header}>
        <Text style={styles.title} accessibilityRole="header">
          {title}
        </Text>
        {action}
      </View>
      {children}
    </View>
  );
}

function TargetRow({
  kind,
  item,
}: {
  kind: "books" | "pages";
  item: GoalTarget;
}) {
  const styles = useThemed(themedStyles);
  const colors = useColors();
  const { t } = useTranslation("statistics");
  const format = useFormat();
  const progress = formatGoalProgress(kind, item, t, format.number);
  const paceText = formatGoalPace(kind, item.pace, t, format.number);
  const planText = formatGoalPlan(kind, item, t, format.number);
  const symbol = paceSymbol(item.pace.status);
  const actualPercent = goalActualPercent(item);
  const barWidth = goalPercent(item);

  const badgeBg =
    item.pace.status === "behind"
      ? colors.lentTint
      : item.pace.status === "missed" || item.pace.status === "upcoming"
        ? colors.chip
        : colors.accentTint;
  const badgeFg =
    item.pace.status === "behind"
      ? colors.lent
      : item.pace.status === "missed" || item.pace.status === "upcoming"
        ? colors.inkMuted
        : colors.accent;
  const barColor =
    item.pace.status === "behind"
      ? colors.lent
      : item.pace.status === "missed"
        ? colors.control
        : colors.accent;

  return (
    <View style={styles.target}>
      <View style={styles.topRow}>
        <View style={styles.leftRow}>
          <Text style={styles.targetText}>{progress}</Text>
          {paceText && (
            <View style={[styles.badge, { backgroundColor: badgeBg }]}>
              {symbol && (
                <PlatformSymbol name={symbol} size={13} color={badgeFg} />
              )}
              <Text style={[styles.badgeText, { color: badgeFg }]}>
                {paceText}
              </Text>
            </View>
          )}
        </View>
        <Text style={styles.percent}>{format.number(actualPercent)}%</Text>
      </View>
      <View style={styles.track}>
        <View
          style={[
            styles.fill,
            { width: `${barWidth}%`, backgroundColor: barColor },
          ]}
        />
      </View>
      {planText && <Text style={styles.planText}>{planText}</Text>}
    </View>
  );
}

export function GoalSection({
  year,
  isHousehold,
  isSelf,
  goal,
  memberGoals,
  onEdit,
}: {
  year: number;
  isHousehold: boolean;
  isSelf: boolean;
  goal: GoalProgressData | null;
  memberGoals: MemberGoalData[];
  onEdit: () => void;
}) {
  const styles = useThemed(themedStyles);
  const colors = useColors();
  const { t } = useTranslation("statistics");

  if (isHousehold) {
    if (memberGoals.length === 0) return null;
    return (
      <Card title={t("goal.householdTitle")}>
        <View style={styles.members}>
          {memberGoals.map((member) => (
            <View key={member.user.id} style={styles.member}>
              <Text style={styles.memberName}>{member.user.name}</Text>
              {member.books && <TargetRow kind="books" item={member.books} />}
              {member.pages && <TargetRow kind="pages" item={member.pages} />}
            </View>
          ))}
        </View>
      </Card>
    );
  }

  if (!goal) {
    if (!isSelf) return null;
    return (
      <View style={styles.emptyCard}>
        <View style={styles.emptyLeft}>
          <PlatformSymbol name="target" size={16} color={colors.accent} />
          <Text style={styles.emptyText}>{t("goal.setForYear", { year })}</Text>
        </View>
        <Pressable
          accessibilityRole="button"
          hitSlop={8}
          onPress={onEdit}
          style={({ pressed }) => [pressed && styles.pressed]}
        >
          <Text style={styles.actionText}>{t("goal.set")}</Text>
        </Pressable>
      </View>
    );
  }

  return (
    <Card
      title={t("goal.title")}
      action={
        isSelf ? (
          <Pressable
            accessibilityRole="button"
            hitSlop={8}
            onPress={onEdit}
            style={({ pressed }) => [pressed && styles.pressed]}
          >
            <Text style={styles.actionText}>{t("goal.edit")}</Text>
          </Pressable>
        ) : undefined
      }
    >
      <View style={styles.targets}>
        {goal.books && <TargetRow kind="books" item={goal.books} />}
        {goal.pages && <TargetRow kind="pages" item={goal.pages} />}
      </View>
    </Card>
  );
}

const themedStyles = themed((colors) =>
  StyleSheet.create({
    card: { gap: 14, padding: 14 },
    header: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: 12,
    },
    title: {
      fontSize: 14,
      lineHeight: 20,
      fontWeight: "600",
      color: colors.ink,
    },
    emptyCard: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: 12,
      paddingHorizontal: 14,
      paddingVertical: 12,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: 12,
      backgroundColor: colors.surface,
    },
    emptyLeft: {
      flex: 1,
      flexDirection: "row",
      alignItems: "center",
      gap: 8,
    },
    emptyText: {
      flex: 1,
      fontSize: 14,
      lineHeight: 20,
      color: colors.inkMuted,
    },
    actionText: {
      fontSize: 14,
      lineHeight: 20,
      fontWeight: "600",
      color: colors.accent,
    },
    pressed: { opacity: 0.7 },
    targets: { gap: 14 },
    members: { gap: 16 },
    member: { gap: 10 },
    memberName: {
      fontSize: 14,
      lineHeight: 20,
      fontWeight: "600",
      color: colors.ink,
    },
    target: { gap: 8 },
    topRow: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: 10,
    },
    leftRow: {
      flex: 1,
      flexDirection: "row",
      flexWrap: "wrap",
      alignItems: "center",
      gap: 8,
    },
    targetText: {
      fontSize: 14,
      lineHeight: 20,
      fontWeight: "500",
      color: colors.ink,
      fontVariant: ["tabular-nums"],
    },
    badge: {
      flexDirection: "row",
      alignItems: "center",
      gap: 4,
      paddingHorizontal: 8,
      paddingVertical: 2,
      borderRadius: 999,
    },
    badgeText: {
      fontSize: 12,
      lineHeight: 16,
      fontWeight: "500",
    },
    percent: {
      fontSize: 14,
      lineHeight: 20,
      fontWeight: "600",
      color: colors.inkMuted,
      fontVariant: ["tabular-nums"],
    },
    track: {
      height: 10,
      borderRadius: 5,
      backgroundColor: colors.border,
      overflow: "hidden",
    },
    planText: {
      fontSize: 12,
      lineHeight: 16,
      color: colors.inkMuted,
    },
    fill: {
      height: 10,
      borderRadius: 5,
    },
  }),
);
