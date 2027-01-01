import {
  type GoalMeaning,
  goalMeaning,
  steppedGoal,
  suggestedGoal,
} from "@hootshelf/core";
import { router, useLocalSearchParams } from "expo-router";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { removeReadingGoal, setReadingGoal } from "../../data/queue.ts";
import { statistics } from "../../data/statistics.ts";
import { useFormat } from "../../format.ts";
import { themed, useColors, useThemed } from "../../use-colors.ts";
import { useLocalData } from "../../use-local-data.ts";
import { useToday } from "../../use-today.ts";
import { useSession } from "../session/session.ts";
import { ActionButton, ActionReason } from "../shell/action-button.tsx";
import { useCard } from "../shell/card.ts";
import { feel } from "../shell/feel.ts";
import { TextButton } from "../shell/form-controls.tsx";
import { SheetContent } from "../shell/sheet.tsx";
import { PlatformSymbol } from "../shell/symbol.tsx";
import { titleFont } from "../shell/title-font.ts";
import { useAction } from "../shell/use-action.ts";
import { queueChange } from "../sync/save-change.ts";
import { type GoalKind, goalSteps } from "./goal-steps.ts";

export function GoalSheet() {
  const params = useLocalSearchParams<{ year: string }>();
  const year = Number(params.year);
  if (!Number.isInteger(year) || year < 0 || year > 9999) return null;
  return <YearGoal year={year} />;
}

function YearGoal({ year }: { year: number }) {
  const { t } = useTranslation(["journal", "statistics"]);
  const format = useFormat();
  const userId = useSession().user?.id ?? "";
  const today = useToday();
  const thisYear = Number(today.slice(0, 4));
  const now = useLocalData((db) => statistics(db, userId, year, today));
  const last = useLocalData((db) => statistics(db, userId, year - 1, today));
  const goal = now?.goal ?? null;
  const suggestion = suggestedGoal(
    last && { books: last.booksFinished, pages: last.pagesRead },
  );
  const [books, setBooks] = useState(() =>
    goal ? (goal.books?.target ?? null) : suggestion.books,
  );
  const [pages, setPages] = useState(() =>
    goal ? (goal.pages?.target ?? null) : suggestion.pages,
  );
  const [isFirst] = useState(goal === null);
  const isNone = books === null && pages === null;

  const save = useAction({
    run: async () => {
      if (!isNone) {
        queueChange((db, actor) =>
          setReadingGoal(db, actor, { year, books, pages }),
        );
      } else if (goal) {
        queueChange((db, actor) => removeReadingGoal(db, actor, { year }));
      }
    },
    settled: () => router.back(),
  });

  const readBefore = () => {
    const read = (said: "lastYear" | "soFar", count: number | undefined) =>
      count
        ? t(`goal.${said}`, { count, value: format.number(count) })
        : undefined;
    if (year > thisYear) return read("soFar", last?.booksFinished);
    if (year < thisYear) return undefined;
    return isFirst
      ? read("lastYear", last?.booksFinished)
      : read("soFar", now?.booksFinished);
  };

  return (
    <SheetContent
      title={t("statistics:goal.dialogTitle", { year })}
      subtitle={readBefore()}
      footer={
        <>
          <ActionButton
            action={save}
            words={{
              idle: t("goal.save"),
              done: isNone ? t("goal.removed", { year }) : t("goal.saved"),
            }}
            wide
          />
          <ActionReason action={save} />
        </>
      }
    >
      <GoalStepper
        kind="books"
        label={t("statistics:goal.booksLabel")}
        value={books}
        start={suggestion.books}
        meaning={
          books === null
            ? null
            : goalMeaning("books", {
                target: books,
                current: now?.booksFinished ?? 0,
                year,
                today,
              })
        }
        onChange={setBooks}
      />
      <GoalStepper
        kind="pages"
        label={t("statistics:goal.pagesLabel")}
        value={pages}
        start={suggestion.pages}
        meaning={
          pages === null
            ? null
            : goalMeaning("pages", {
                target: pages,
                current: now?.pagesRead ?? 0,
                year,
                today,
              })
        }
        onChange={setPages}
      />
    </SheetContent>
  );
}

function useMeaningText(kind: GoalKind) {
  const { t } = useTranslation("journal");
  const format = useFormat();
  return (meaning: GoalMeaning) => {
    if (meaning.says === "reached") return t("goal.reached");
    const amount = {
      count: meaning.count,
      value: format.number(meaning.count),
    };
    switch (meaning.says) {
      case "perMonth":
        return t("goal.booksPerMonth", amount);
      case "every":
        return t("goal.bookEvery", amount);
      case "perDay":
        return t(
          kind === "books" ? "goal.booksPerDay" : "goal.pagesPerDay",
          amount,
        );
      case "perWeek":
        return t("goal.pagesPerWeek", amount);
      case "perWeekNow":
        return t("goal.pagesPerWeekNow", amount);
    }
  };
}

/** How long a finger rests on a button until the steps repeat, and how often. */
const repeatAfter = 350;
const repeatEvery = 100;

function GoalStepper({
  kind,
  label,
  value,
  start,
  meaning,
  onChange,
}: {
  kind: GoalKind;
  label: string;
  /** Null for no goal. */
  value: number | null;
  /** Where a goal begins that there was not. */
  start: number;
  meaning: GoalMeaning | null;
  onChange: (value: number | null) => void;
}) {
  const styles = useThemed(themedStyles);
  const card = useCard();
  const { t } = useTranslation(["journal", "statistics"]);
  const format = useFormat();
  const meaningText = useMeaningText(kind);
  const [held, setHeld] = useState<1 | -1 | null>(null);

  const stepped = (by: 1 | -1) => {
    if (value === null) return by > 0 ? start : null;
    return steppedGoal(value, by, goalSteps[kind]);
  };
  const step = (by: 1 | -1) => {
    const next = stepped(by);
    if (next === value) return;
    onChange(next);
    feel("tick");
  };
  // Each step waits for the one before it to be drawn, so neither steps nor
  // vibrations queue up on a busy phone, and the last one ends it.
  useEffect(() => {
    if (held === null) return;
    const timer = setTimeout(() => step(held), repeatEvery);
    return () => clearTimeout(timer);
  });

  const amount = value === null ? t("goal.none") : format.number(value);
  const means = meaning && meaningText(meaning);
  const change = value === null ? t("statistics:goal.set") : t("goal.none");
  const button = (by: 1 | -1) => (
    <StepButton
      by={by}
      ends={stepped(by) === value}
      onPress={() => step(by)}
      onHold={() => setHeld(by)}
      onLetGo={() => setHeld(null)}
    />
  );
  return (
    <View style={[styles.goal, card]}>
      <View
        accessible
        accessibilityRole="adjustable"
        accessibilityLabel={label}
        accessibilityValue={{
          text: [amount, means].filter(Boolean).join(", "),
        }}
        accessibilityActions={[{ name: "increment" }, { name: "decrement" }]}
        onAccessibilityAction={({ nativeEvent }) =>
          step(nativeEvent.actionName === "increment" ? 1 : -1)
        }
      >
        <View importantForAccessibility="no-hide-descendants">
          <Text style={styles.label}>{label}</Text>
          <View style={styles.stepper}>
            {button(-1)}
            <Text
              style={[styles.amount, value === null && styles.none]}
              numberOfLines={1}
              adjustsFontSizeToFit
            >
              {amount}
            </Text>
            {button(1)}
          </View>
          {/* A space keeps the line, or the sheet would change its height. */}
          <Text style={styles.meaning}>{means ?? "\u00a0"}</Text>
        </View>
      </View>
      <View style={styles.clear}>
        <TextButton
          label={change}
          accessibilityLabel={`${change}, ${label}`}
          onPress={() => onChange(value === null ? start : null)}
        />
      </View>
    </View>
  );
}

/** Heard as part of its stepper, which a screen reader adjusts as a whole. */
function StepButton({
  by,
  ends,
  onPress,
  onHold,
  onLetGo,
}: {
  by: 1 | -1;
  /** Whether it can go no further. */
  ends: boolean;
  onPress: () => void;
  onHold: () => void;
  onLetGo: () => void;
}) {
  const styles = useThemed(themedStyles);
  const colors = useColors();
  return (
    <Pressable
      onPress={onPress}
      onLongPress={onHold}
      delayLongPress={repeatAfter}
      onPressOut={onLetGo}
      style={({ pressed }) => [
        styles.button,
        pressed && styles.pressed,
        ends && styles.ends,
      ]}
    >
      <PlatformSymbol
        name={by > 0 ? "plus" : "minus"}
        size={22}
        color={colors.ink}
        contain
      />
    </Pressable>
  );
}

const buttonSize = 54;

const themedStyles = themed((colors) =>
  StyleSheet.create({
    goal: { paddingTop: 14, paddingHorizontal: 14, paddingBottom: 4 },
    label: {
      fontSize: 15,
      lineHeight: 20,
      fontWeight: "600",
      textAlign: "center",
      color: colors.ink,
    },
    stepper: { flexDirection: "row", alignItems: "center", gap: 12 },
    amount: {
      ...titleFont,
      flex: 1,
      fontSize: 44,
      lineHeight: 56,
      textAlign: "center",
      fontVariant: ["tabular-nums"],
      color: colors.ink,
    },
    none: { fontSize: 24, color: colors.inkMuted },
    meaning: {
      fontSize: 15,
      lineHeight: 21,
      textAlign: "center",
      fontVariant: ["tabular-nums"],
      color: colors.inkMuted,
    },
    clear: { alignItems: "center" },
    button: {
      width: buttonSize,
      height: buttonSize,
      borderRadius: buttonSize / 2,
      alignItems: "center",
      justifyContent: "center",
      borderWidth: 1,
      borderColor: colors.control,
      backgroundColor: colors.surface,
    },
    pressed: { backgroundColor: colors.ground },
    ends: { opacity: 0.4 },
  }),
);
