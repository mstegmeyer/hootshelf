import { lendNote } from "@hootshelf/core";
import { lendSentence } from "@hootshelf/locales/lend-sentence";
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

  return <Text style={styles.note}>{lendSentence(note, t, format)}</Text>;
}

const themedStyles = themed((colors) =>
  StyleSheet.create({
    note: { fontSize: 14, lineHeight: 20, color: colors.inkMuted },
  }),
);
