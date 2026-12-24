import { maxMarkNote } from "@hootshelf/core";
import { router, Stack, useLocalSearchParams } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { StyleSheet } from "react-native";
import { getMark } from "../../data/marks.ts";
import { themed, useThemed } from "../../use-colors.ts";
import { useLocalData } from "../../use-local-data.ts";
import { useReaderLook } from "../reader/look.ts";
import { useReaderSession } from "../reader/reader-session.ts";
import { Field, PrimaryButton } from "../shell/form-controls.tsx";
import { SheetContent } from "../shell/sheet.tsx";
import { draftOf, saveMark } from "./use-marks.ts";

/** A bookmark's note. However the sheet is left, what was typed is kept. */
export function NoteSheet() {
  const styles = useThemed(themedStyles);
  const { t } = useTranslation("marks");
  const { id } = useLocalSearchParams<{ id: string }>();
  const mark = useLocalData((db) => getMark(db, id));
  // Over an open book the sheet has the reader's theme, as its other sheets.
  const reading = useReaderSession() !== null;
  const { palette } = useReaderLook();
  const theme = reading ? palette : null;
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
      ink={theme?.ink}
      footer={<PrimaryButton label={t("done")} onPress={() => router.back()} />}
    >
      {theme && (
        <Stack.Screen
          options={{ contentStyle: { backgroundColor: theme.sheet } }}
        />
      )}
      <Field
        label={t("yourNote")}
        ink={theme?.ink}
        keyboardAppearance={theme?.statusBar === "light" ? "dark" : undefined}
        selectionColor={theme?.accent}
        value={note}
        onChangeText={setNote}
        maxLength={maxMarkNote}
        multiline
        autoFocus
        style={[
          styles.note,
          theme && {
            color: theme.ink,
            backgroundColor: theme.sheet,
            borderColor: theme.muted,
          },
        ]}
      />
    </SheetContent>
  );
}

const themedStyles = themed((colors) =>
  StyleSheet.create({
    note: {
      minHeight: 96,
      maxHeight: 160,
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
