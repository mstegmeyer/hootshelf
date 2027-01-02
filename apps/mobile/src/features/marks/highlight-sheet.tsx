import { maxMarkNote, parseEpubPlace } from "@hootshelf/core";
import { router, Stack, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { StyleSheet, Switch, Text, TextInput, View } from "react-native";
import { getMark } from "../../data/marks.ts";
import { saveReaderSettings } from "../../data/reader-settings.ts";
import { localDb } from "../../local-db.ts";
import { darkColors, fonts, lightColors } from "../../theme.ts";
import { themed, useColors, useThemed } from "../../use-colors.ts";
import { useLocalData } from "../../use-local-data.ts";
import { useReaderLook } from "../reader/look.ts";
import { ReaderAppearance } from "../reader/reader-appearance";
import { useReaderSession } from "../reader/reader-session.ts";
import { AlertText } from "../shell/announce.tsx";
import { PrimaryButton, TextButton } from "../shell/form-controls.tsx";
import { SheetContent } from "../shell/sheet.tsx";
import { useServerReachable } from "../sync/refresh.ts";
import { useNoteDraft } from "./note-draft.ts";
import { removeHighlight } from "./removed.ts";
import { ColourChoice } from "./swatches.tsx";
import { draftOf, saveMark } from "./use-marks.ts";

/**
 * A highlight's colour, note, sharing and removal, or a bookmark's note. Colour
 * and sharing are saved at once, the note when the field or the sheet is left.
 */
export function HighlightSheet() {
  const styles = useThemed(themedStyles);
  const colors = useColors();
  const { t } = useTranslation("marks");
  const { id, note: atNote } = useLocalSearchParams<{
    id: string;
    note?: string;
  }>();
  const mark = useLocalData((db) => getMark(db, id));
  // Over an open book the sheet has the reader's theme, as its other sheets.
  const reading = useReaderSession() !== null;
  const { palette } = useReaderLook();
  const theme = reading ? palette : null;
  const ink = theme?.ink ?? colors.ink;
  const muted = theme?.muted ?? colors.inkMuted;
  const reachable = useServerReachable();
  const [sharedBefore] = useState(mark?.shared);
  const draft = useNoteDraft(id, mark?.note);
  const [removed, setRemoved] = useState(false);
  // Removed on another device while the sheet was open.
  const [opened] = useState(mark !== undefined);

  if (!mark) {
    if (!opened || removed) return null;
    return (
      <SheetContent
        title={t("note")}
        ink={theme?.ink}
        footer={
          <PrimaryButton label={t("done")} onPress={() => router.back()} />
        }
      >
        <AlertText style={[styles.gone, { color: ink }]}>
          {t("noteGone")}
        </AlertText>
      </SheetContent>
    );
  }
  const colour = mark.kind === "highlight" ? mark.colour : null;
  const passage = parseEpubPlace(mark.locator)?.text.highlight ?? "";
  // A note as typed goes with every change, or the change would undo it.
  const save = (change: Partial<ReturnType<typeof draftOf>>) => {
    const typed = draft.unsaved.current;
    draft.unsaved.current = null;
    saveMark({
      ...draftOf(mark),
      ...(typed !== null && { note: typed }),
      ...change,
    });
  };
  const sharing =
    !reachable && mark.shared !== sharedBefore
      ? mark.shared
        ? t("shareOfflineOn")
        : t("shareOfflineOff")
      : mark.shared
        ? t("shareOthers")
        : t("sharePrivate");

  return (
    <SheetContent
      title={colour ? t("highlight") : t("note")}
      ink={theme?.ink}
      footer={
        <>
          <PrimaryButton label={t("done")} onPress={() => router.back()} />
          {colour && (
            <TextButton
              danger
              color={theme ? dangerOn[theme.statusBar] : undefined}
              label={t("removeHighlight")}
              onPress={() => {
                // Undo brings back what was typed, too.
                draft.keep();
                setRemoved(true);
                removeHighlight(getMark(localDb, id) ?? mark);
                router.back();
              }}
            />
          )}
        </>
      }
    >
      {theme && (
        <Stack.Screen
          options={{ contentStyle: { backgroundColor: theme.sheet } }}
        />
      )}
      {colour && (
        <>
          <Text
            numberOfLines={6}
            style={[styles.passage, { color: ink, borderLeftColor: muted }]}
          >
            {passage.replace(/\s+/g, " ")}
          </Text>
          <ColourChoice
            value={colour}
            onChange={(next) => {
              saveReaderSettings(localDb, { highlightColour: next });
              save({ colour: next });
            }}
            ink={ink}
            muted={muted}
          />
        </>
      )}
      <TextInput
        accessibilityLabel={t("yourNote")}
        placeholder={t("noteField")}
        placeholderTextColor={muted}
        keyboardAppearance={theme?.statusBar === "light" ? "dark" : undefined}
        selectionColor={theme?.accent}
        value={draft.value}
        onChangeText={draft.type}
        onBlur={draft.keep}
        maxLength={maxMarkNote}
        multiline
        autoFocus={atNote === "1" || !colour}
        style={[
          styles.note,
          theme && {
            color: theme.ink,
            backgroundColor: theme.sheet,
            borderColor: theme.muted,
          },
        ]}
      />
      {colour && (
        <View style={styles.share}>
          <View style={styles.shareText}>
            <Text style={[styles.shareLabel, { color: ink }]}>
              {t("share")}
            </Text>
            <Text style={[styles.shareHint, { color: muted }]}>{sharing}</Text>
          </View>
          <ReaderAppearance
            dark={theme ? theme.statusBar === "light" : undefined}
          >
            <Switch
              accessibilityLabel={t("share")}
              accessibilityHint={sharing}
              value={mark.shared}
              onValueChange={(shared) => {
                save({ shared });
              }}
              trackColor={{
                true: theme?.accent ?? colors.accent,
                // As Android draws it by itself, but in the reader's ink.
                false: theme ? `${theme.ink}4d` : undefined,
              }}
            />
          </ReaderAppearance>
        </View>
      )}
    </SheetContent>
  );
}

// The palette's status bar tells which ground the sheet has.
const dangerOn = { dark: lightColors.danger, light: darkColors.danger };

const themedStyles = themed((colors) =>
  StyleSheet.create({
    gone: { fontSize: 15, lineHeight: 21 },
    passage: {
      fontFamily: fonts.passage,
      fontSize: 15,
      lineHeight: 21,
      borderLeftWidth: 3,
      paddingLeft: 10,
    },
    note: {
      minHeight: 72,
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
    share: { flexDirection: "row", alignItems: "center", gap: 12 },
    shareText: { flex: 1, gap: 2 },
    shareLabel: { fontSize: 16, lineHeight: 21 },
    shareHint: { fontSize: 13, lineHeight: 18 },
  }),
);
