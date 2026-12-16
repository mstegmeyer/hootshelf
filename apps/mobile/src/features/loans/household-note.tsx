import { lendNote } from "@hootshelf/core";
import { useTranslation } from "react-i18next";
import { StyleSheet, Text } from "react-native";
import { getMyReading, householdReading } from "../../data/reading.ts";
import { useFormat } from "../../format.ts";
import { themed, useThemed } from "../../use-colors.ts";
import { useLocalData } from "../../use-local-data.ts";
import { useSession } from "../session/session.ts";

/** Who in the household is reading or wants the book; information only. */
export function HouseholdNote({ bookId }: { bookId: string }) {
  const styles = useThemed(themedStyles);
  const { t } = useTranslation("loans");
  const format = useFormat();
  const userId = useSession().user?.id ?? "";
  const note = useLocalData((db) =>
    lendNote(
      getMyReading(db, userId, bookId)?.current,
      householdReading(db, userId, bookId)?.items ?? [],
    ),
  );
  if (!note) return null;

  const sentences: string[] = [];
  if (note.mine) {
    const { page, time } = note.mine;
    sentences.push(
      page !== null
        ? t("lend.household.youReadingPage", { page: format.number(page) })
        : time !== null
          ? t("lend.household.youReadingTime", { time: format.length(time) })
          : t("lend.household.youReading"),
    );
  }
  if (note.reading.length > 0) {
    sentences.push(
      t("lend.household.reading", {
        names: format.list(note.reading),
        count: note.reading.length,
      }),
    );
  }
  if (note.wanting.length > 0) {
    sentences.push(
      t("lend.household.wants", {
        names: format.list(note.wanting),
        count: note.wanting.length,
      }),
    );
  }
  return <Text style={styles.note}>{sentences.join(" ")}</Text>;
}

const themedStyles = themed((colors) =>
  StyleSheet.create({
    note: { fontSize: 14, lineHeight: 20, color: colors.inkMuted },
  }),
);
