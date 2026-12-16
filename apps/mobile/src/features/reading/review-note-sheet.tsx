import { maxReviewNote } from "@hootshelf/core";
import { router, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { StyleSheet, Text } from "react-native";
import { type RefusalCode, setReview } from "../../data/queue.ts";
import { getMyReading } from "../../data/reading.ts";
import { themed, useThemed } from "../../use-colors.ts";
import { useLocalData } from "../../use-local-data.ts";
import { useSession } from "../session/session.ts";
import { Field, PrimaryButton } from "../shell/form-controls.tsx";
import { RefusalText, SheetContent } from "../shell/sheet.tsx";
import { saveChange } from "../sync/save-change.ts";
import { useReadingRefusal } from "./refusal.ts";

/**
 * Writes, changes or removes (left blank) the note on the finished
 * read-through of a book. Only the note is sent, so a rating given elsewhere
 * meanwhile stays.
 */
export function ReviewNoteSheet() {
  const styles = useThemed(themedStyles);
  const { bookId } = useLocalSearchParams<{ bookId: string }>();
  const { t } = useTranslation(["reading", "common"]);
  const refusalMessage = useReadingRefusal();
  const userId = useSession().user?.id ?? "";
  const current = useLocalData((db) =>
    getMyReading(db, userId, bookId),
  )?.current;
  const [note, setNote] = useState(() => current?.note ?? "");
  const [refusal, setRefusal] = useState<RefusalCode | null>(null);

  const save = () => {
    if (!current) return;
    const refused = saveChange((db, actor) =>
      setReview(db, actor, {
        bookId,
        readingId: current.id,
        note,
      }),
    );
    if (refused) setRefusal(refused);
    else router.back();
  };

  return (
    <SheetContent
      title={t(current?.note ? "review.editNote" : "review.addNote")}
      footer={
        <>
          <RefusalText message={refusal && refusalMessage(refusal)} />
          <PrimaryButton label={t("common:form.save")} onPress={save} />
        </>
      }
    >
      <Field
        label={t("review.note")}
        value={note}
        onChangeText={setNote}
        maxLength={maxReviewNote}
        multiline
        autoFocus
        style={styles.note}
      />
      <Text style={styles.visible}>{t("review.visible")}</Text>
    </SheetContent>
  );
}

const themedStyles = themed((colors) =>
  StyleSheet.create({
    note: {
      minHeight: 120,
      paddingHorizontal: 14,
      paddingTop: 12,
      paddingBottom: 12,
      borderWidth: 1,
      borderColor: colors.control,
      borderRadius: 10,
      backgroundColor: colors.surface,
      fontSize: 16,
      lineHeight: 22,
      color: colors.ink,
      textAlignVertical: "top",
    },
    visible: { fontSize: 13, lineHeight: 18, color: colors.inkMuted },
  }),
);
