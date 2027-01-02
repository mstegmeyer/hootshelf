import { maxMarkNote } from "@hootshelf/core";
import type { RefObject } from "react";
import { useTranslation } from "react-i18next";
import { Pressable, StyleSheet, Text, TextInput } from "react-native";
import { getMark, type Mark } from "../../data/marks.ts";
import { themed, useColors, useThemed } from "../../use-colors.ts";
import { useLocalData } from "../../use-local-data.ts";
import { AlertText } from "../shell/announce.tsx";
import { useNoteDraft } from "./note-draft.ts";

type Props = {
  mark: Mark;
  /** Whether the field is there instead of the note or "Add a note". */
  open: boolean;
  onOpen: () => void;
  onClose: () => void;
  /** Is given what writes the typed text while the field is there. */
  keepRef: RefObject<(() => void) | null>;
};

/** A mark's note on its card. A press makes it a field. */
export function NoteField({ mark, open, onOpen, onClose, keepRef }: Props) {
  const styles = useThemed(themedStyles);
  const { t } = useTranslation("marks");
  if (open) {
    return <Editor mark={mark} onClose={onClose} keepRef={keepRef} />;
  }
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={mark.note ? t("editNote") : undefined}
      accessibilityValue={mark.note ? { text: mark.note } : undefined}
      onPress={onOpen}
      style={({ pressed }) => [styles.closed, pressed && styles.pressed]}
    >
      <Text style={mark.note ? styles.note : styles.add}>
        {mark.note ?? t("noteField")}
      </Text>
    </Pressable>
  );
}

function Editor({
  mark,
  onClose,
  keepRef,
}: Pick<Props, "mark" | "onClose" | "keepRef">) {
  const styles = useThemed(themedStyles);
  const colors = useColors();
  const { t } = useTranslation("marks");
  const draft = useNoteDraft(mark.id, mark.note);
  keepRef.current = draft.keep;
  const isGone = useLocalData((db) => getMark(db, mark.id) === undefined);
  if (isGone) {
    return <AlertText style={styles.gone}>{t("noteGone")}</AlertText>;
  }
  return (
    <TextInput
      accessibilityLabel={t("yourNote")}
      placeholder={t("noteField")}
      placeholderTextColor={colors.inkMuted}
      value={draft.value}
      onChangeText={draft.type}
      onBlur={() => {
        draft.keep();
        onClose();
      }}
      maxLength={maxMarkNote}
      multiline
      // A long note scrolls in its field, which then stays above the keyboard.
      autoFocus
      style={styles.field}
    />
  );
}

const themedStyles = themed((colors) =>
  StyleSheet.create({
    closed: { minHeight: 44, justifyContent: "center" },
    pressed: { opacity: 0.5 },
    note: { fontSize: 15, lineHeight: 21, color: colors.ink },
    add: { fontSize: 15, lineHeight: 20, color: colors.accent },
    gone: { fontSize: 14, lineHeight: 20, color: colors.danger },
    field: {
      minHeight: 72,
      maxHeight: 200,
      paddingHorizontal: 12,
      paddingVertical: 10,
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
