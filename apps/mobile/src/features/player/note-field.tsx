import { maxMarkNote } from "@hootshelf/core";
import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { StyleSheet, TextInput } from "react-native";
import type { Mark } from "../../data/marks.ts";
import { corners } from "../../theme.ts";
import { themed, useColors, useThemed } from "../../use-colors.ts";
import { saveNote } from "../marks/player-marks.ts";
import { whenInterrupted } from "../shell/while-active.ts";

/**
 * A bookmark's note, typed in the player. It is kept when the field is left,
 * when the player closes and when the app leaves the front.
 */
export function NoteField({
  mark,
  onLeave,
}: {
  mark: Mark;
  onLeave: () => void;
}) {
  const colors = useColors();
  const styles = useThemed(themedStyles);
  const { t } = useTranslation("marks");
  const [note, setNote] = useState(mark.note ?? "");
  const typed = useRef(note);
  typed.current = note;
  // What the field held when it was opened, or at its last save.
  const saved = useRef(note);
  const save = useCallback(() => {
    saveNote(mark.id, saved.current, typed.current);
    saved.current = typed.current;
  }, [mark.id]);

  useEffect(() => {
    const stop = whenInterrupted(save);
    return () => {
      stop();
      save();
    };
  }, [save]);

  return (
    <TextInput
      accessibilityLabel={t("yourNote")}
      placeholder={t("noteField")}
      placeholderTextColor={colors.inkMuted}
      selectionColor={colors.accent}
      keyboardAppearance="dark"
      value={note}
      onChangeText={setNote}
      onBlur={() => {
        save();
        onLeave();
      }}
      maxLength={maxMarkNote}
      multiline
      submitBehavior="blurAndSubmit"
      returnKeyType="done"
      autoFocus
      style={styles.field}
    />
  );
}

const themedStyles = themed((colors) =>
  StyleSheet.create({
    field: {
      alignSelf: "stretch",
      minHeight: 44,
      maxHeight: 120,
      paddingHorizontal: 14,
      paddingVertical: 10,
      borderWidth: 1,
      borderColor: colors.control,
      borderRadius: corners.control,
      backgroundColor: colors.segmentTrack,
      fontSize: 16,
      color: colors.ink,
    },
  }),
);
