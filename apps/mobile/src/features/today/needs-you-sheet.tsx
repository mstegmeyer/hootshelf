import { router, useIsFocused } from "expo-router";
import { useEffect } from "react";
import { useTranslation } from "react-i18next";
import { Pressable, ScrollView, StyleSheet, Text } from "react-native";
import { activityCount } from "../../data/activity.ts";
import { byPerson } from "../../data/people.ts";
import { themed, useThemed } from "../../use-colors.ts";
import { useLocalData } from "../../use-local-data.ts";
import { LoansByPerson } from "../people/loans-by-person.tsx";
import { useKeptLoans, useOpenLoans } from "../people/open-loans.ts";
import { useCard } from "../shell/card.ts";
import { Chevron } from "../shell/chevron.tsx";
import { readableColumn, sheetMargin } from "../shell/layout.ts";
import { useSheetBottom } from "../shell/sheet.tsx";
import { useSheetSides } from "../shell/side-space.tsx";
import { titleFont } from "../shell/title-font.ts";
import { useHeld } from "../sync/held.ts";
import { openActivity } from "../you/open-you.ts";

/** The late loans and what else waits for a look; it closes after the last. */
export function NeedsYouSheet() {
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
  useEffect(() => {
    if (isDone && isFocused) router.back();
  }, [isDone, isFocused]);
  const bottom = useSheetBottom();
  const sides = useSheetSides(sheetMargin);
  return (
    <ScrollView
      style={styles.scroll}
      contentContainerStyle={[
        styles.content,
        sides,
        { paddingBottom: bottom + 16 },
      ]}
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
    scroll: { flexGrow: 0 },
    content: { ...readableColumn, gap: 12, paddingTop: 28 },
    title: { ...titleFont, fontSize: 24, lineHeight: 30, color: colors.ink },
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
