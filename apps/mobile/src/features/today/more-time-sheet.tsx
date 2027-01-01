import {
  actionTimes,
  fromIsoDate,
  moreTime,
  moreTimeFrom,
  moreTimeSteps,
  toIsoDate,
} from "@hootshelf/core";
import DateTimePicker, {
  DateTimePickerAndroid,
} from "@react-native-community/datetimepicker";
import { router, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { StyleSheet } from "react-native";
import { listLoans } from "../../data/loans.ts";
import type { RefusalCode } from "../../data/queue.ts";
import { useFormat } from "../../format.ts";
import { calendarTint } from "../../theme.ts";
import { useIsDark } from "../../use-colors.ts";
import { useLocalData } from "../../use-local-data.ts";
import { useToday } from "../../use-today.ts";
import { useLoanRefusal } from "../loans/refusal.ts";
import { feel } from "../shell/feel.ts";
import { SecondaryButton, TextButton } from "../shell/form-controls.tsx";
import { RefusalText, SheetContent } from "../shell/sheet.tsx";
import { showSnackbar } from "../shell/snackbar.tsx";
import { giveMoreTime, giveMoreTimeOnPage } from "./more-time.ts";

const names = {
  1: "needs.oneWeek",
  month: "needs.oneMonth",
} as const;

/** Puts a loan's due day off. */
export function MoreTimeSheet() {
  const { t, i18n } = useTranslation(["today", "loans", "common"]);
  const isDark = useIsDark();
  const format = useFormat();
  const today = useToday();
  const refusalMessage = useLoanRefusal("edit");
  const { loanId, from } = useLocalSearchParams<{
    loanId: string;
    from?: "book";
  }>();
  const loan = useLocalData((db) =>
    (["lent", "borrowed"] as const)
      .flatMap((list) => listLoans(db, list).items)
      .find((item) => item.id === loanId),
  );
  const [refusal, setRefusal] = useState<RefusalCode | null>(null);
  const [picksDay, setPicksDay] = useState(false);
  if (!loan) return null;
  const tell = (dueOn: string, undo: () => boolean) => {
    feel("done");
    const date = format.shortDay(dueOn, today);
    showSnackbar({
      message:
        loan.direction === "lent"
          ? t("loans:lend.dueBack", { date })
          : t("loans:card.goesBack", { date }),
      undoMs: actionTimes.undo,
      action: {
        label: t("common:action.undo"),
        onPress: () => {
          if (undo()) return;
          showSnackbar({ message: t("needs.changed"), tone: "error" });
        },
      },
    });
  };
  const give = (dueOn: string) => {
    const refused =
      from === "book"
        ? giveMoreTimeOnPage(loan, dueOn, (undo) => tell(dueOn, undo))
        : giveMoreTime(loan, dueOn);
    if (refused) setRefusal(refused);
    else router.back();
  };
  const start = fromIsoDate(moreTimeFrom(today, loan.dueOn));
  const picker = {
    mode: "date" as const,
    value: start,
    minimumDate: start,
    onValueChange: (_: unknown, day: Date) => give(toIsoDate(day)),
  };
  return (
    <SheetContent
      title={t("needs.moreTime")}
      subtitle={loan.book.title}
      footer={
        <>
          <RefusalText message={refusal && refusalMessage(refusal)} />
          <TextButton
            label={t("common:form.cancel")}
            onPress={() => router.back()}
          />
        </>
      }
    >
      {picksDay ? (
        <DateTimePicker
          {...picker}
          display="inline"
          locale={i18n.resolvedLanguage}
          accentColor={calendarTint(isDark)}
          style={styles.calendar}
        />
      ) : (
        <>
          {moreTimeSteps.map((step) => (
            <SecondaryButton
              key={step}
              label={t(names[step])}
              onPress={() => give(moreTime(today, loan.dueOn, step))}
            />
          ))}
          <SecondaryButton
            label={t("loans:lend.pickDay")}
            onPress={() => {
              // Android asks in a dialog of its own, over the card.
              if (process.env.EXPO_OS === "android") {
                void DateTimePickerAndroid.open(picker);
              } else {
                setPicksDay(true);
              }
            }}
          />
        </>
      )}
    </SheetContent>
  );
}

const styles = StyleSheet.create({
  // Only as wide as it is, and so in the middle.
  calendar: { alignSelf: "center" },
});
