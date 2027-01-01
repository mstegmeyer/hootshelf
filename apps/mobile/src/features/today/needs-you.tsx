import { useFocusEffect } from "expo-router";
import { useCallback } from "react";
import { useTranslation } from "react-i18next";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { activityCount } from "../../data/activity.ts";
import { themed, useThemed } from "../../use-colors.ts";
import { useLocalData } from "../../use-local-data.ts";
import { useHeldCard } from "../loans/due-choice.ts";
import { LoanCard } from "../people/loan-card.tsx";
import { useKeptLoans, useOpenLoans } from "../people/open-loans.ts";
import { useCard } from "../shell/card.ts";
import { Chevron } from "../shell/chevron.tsx";
import { titleFont } from "../shell/title-font.ts";
import { useHeld } from "../sync/held.ts";
import { useWaitingIds } from "../sync/waiting-mark.tsx";
import { openActivity } from "../you/open-you.ts";
import { dueBefore, endOffers } from "./more-time.ts";

/** The loans that are late and what else waits for a look. */
export function NeedsYou() {
  const styles = useThemed(themedStyles);
  const card = useCard();
  const { t } = useTranslation("today");
  const kept = useKeptLoans("today").ids;
  const held = useHeldCard("today");
  const loans = useOpenLoans("today")
    .filter(({ loan, daysLate }) => daysLate > 0 || kept.includes(loan.id))
    .sort((a, b) => {
      const key = ({ loan }: typeof a) =>
        `${loan.direction === "lent" ? 0 : 1}${
          (held?.loanId === loan.id ? held.before : dueBefore(loan.id)) ??
          loan.dueOn
        }`;
      return key(a).localeCompare(key(b));
    });
  const waiting = useWaitingIds().loans;
  const { has } = useHeld();
  const count = useLocalData((db) => activityCount(db, has));
  useFocusEffect(useCallback(() => endOffers, []));
  if (loans.length === 0 && count === 0) return null;
  return (
    <View style={styles.section}>
      <Text accessibilityRole="header" style={styles.title}>
        {t("needs.title")}
      </Text>
      <View>
        {loans.map(({ loan, daysLate }) => (
          <LoanCard
            key={loan.id}
            loan={loan}
            daysLate={daysLate}
            box="today"
            waiting={waiting.has(loan.id)}
          />
        ))}
      </View>
      {count > 0 && (
        <Pressable
          accessibilityRole="button"
          onPress={openActivity}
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
    </View>
  );
}

const themedStyles = themed((colors) =>
  StyleSheet.create({
    section: { gap: 4 },
    title: { ...titleFont, fontSize: 20, lineHeight: 26, color: colors.ink },
    activity: {
      minHeight: 54,
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: 12,
      marginTop: 5,
      paddingHorizontal: 16,
      paddingVertical: 12,
    },
    pressed: { opacity: 0.7 },
    text: { flexShrink: 1, fontSize: 16, lineHeight: 22, color: colors.ink },
  }),
);
