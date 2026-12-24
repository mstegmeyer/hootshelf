import { maxMarkNote } from "@hootshelf/core";
import { router, useLocalSearchParams } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { StyleSheet } from "react-native";
import { getMark } from "../../data/marks.ts";
import { themed, useThemed } from "../../use-colors.ts";
import { useLocalData } from "../../use-local-data.ts";
import { Field, PrimaryButton } from "../shell/form-controls.tsx";
import { SheetContent } from "../shell/sheet.tsx";
import { draftOf, saveMark } from "./use-marks.ts";

/** A bookmark's note. However the sheet is left, what was typed is kept. */
export function NoteSheet() {
  const styles = useThemed(themedStyles);
  const { t } = useTranslation("marks");
  const { id } = useLocalSearchParams<{ id: string }>();
  const mark = useLocalData((db) => getMark(db, id));
  const [note, setNote] = useState(() => mark?.note ?? "");
  const latest = useRef({ mark, note });
  latest.current = { mark, note };

  useEffect(
    () => () => {
      const { mark, note } = latest.current;
      if (mark && (note.trim() || null) !== mark.note) {
        saveMark({ ...draftOf(mark), note });
      }
    },
    [],
  );

  return (
    <SheetContent
      title={t("note")}
      footer={<PrimaryButton label={t("done")} onPress={() => router.back()} />}
    >
      <Field
        label={t("yourNote")}
        value={note}
        onChangeText={setNote}
        maxLength={maxMarkNote}
        multiline
        autoFocus
        style={styles.note}
      />
    </SheetContent>
  );
}

const themedStyles = themed((colors) =>
  StyleSheet.create({
    note: {
      minHeight: 120,
      maxHeight: 180,
      paddingHorizontal: 14,
      paddingVertical: 12,
      borderWidth: 1,
      borderColor: colors.control,
      borderRadius: 10,
      backgroundColor: colors.surface,
      fontSize: 16,
      lineHeight: 22,
      color: colors.ink,
      textAlignVertical: "top",
    },
  }),
);
