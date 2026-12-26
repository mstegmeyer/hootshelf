import { maxMarkNote, parseEpubPlace } from "@hootshelf/core";
import { router, Stack, useLocalSearchParams } from "expo-router";
import { useEffect, useRef, useState } from "react";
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
import { PrimaryButton, TextButton } from "../shell/form-controls.tsx";
import { SheetContent } from "../shell/sheet.tsx";
import { useServerReachable } from "../sync/refresh.ts";
import { removeHighlight } from "./removed.ts";
import { ColourChoice } from "./swatches.tsx";
import { draftOf, saveMark } from "./use-marks.ts";

/**
 * A highlight: colour, note, sharing and removal. Colour and sharing are saved
 * at once, the note however the sheet is left.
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

  if (!mark?.colour) return null;
  const passage = parseEpubPlace(mark.locator)?.text.highlight ?? "";
  // The note as typed goes with every change, or the change would undo it.
  const save = (change: Partial<ReturnType<typeof draftOf>>) =>
    saveMark({ ...draftOf(mark), note, ...change });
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
      title={t("highlight")}
      ink={theme?.ink}
      footer={
        <>
          <PrimaryButton label={t("done")} onPress={() => router.back()} />
          <TextButton
            danger
            color={theme ? dangerOn[theme.statusBar] : undefined}
            label={t("removeHighlight")}
            onPress={() => {
              latest.current = { mark: undefined, note };
              removeHighlight(mark);
              router.back();
            }}
          />
        </>
      }
    >
      {theme && (
        <Stack.Screen
          options={{ contentStyle: { backgroundColor: theme.sheet } }}
        />
      )}
      <Text
        numberOfLines={6}
        style={[styles.passage, { color: ink, borderLeftColor: muted }]}
      >
        {passage.replace(/\s+/g, " ")}
      </Text>
      <ColourChoice
        value={mark.colour}
        onChange={(colour) => {
          saveReaderSettings(localDb, { highlightColour: colour });
          save({ colour });
        }}
        ink={ink}
        muted={muted}
      />
      <TextInput
        accessibilityLabel={t("yourNote")}
        placeholder={t("noteField")}
        placeholderTextColor={muted}
        keyboardAppearance={theme?.statusBar === "light" ? "dark" : undefined}
        selectionColor={theme?.accent}
        value={note}
        onChangeText={setNote}
        maxLength={maxMarkNote}
        multiline
        autoFocus={atNote === "1"}
        style={[
          styles.note,
          theme && {
            color: theme.ink,
            backgroundColor: theme.sheet,
            borderColor: theme.muted,
          },
        ]}
      />
      <View style={styles.share}>
        <View style={styles.shareText}>
          <Text style={[styles.shareLabel, { color: ink }]}>{t("share")}</Text>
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
    </SheetContent>
  );
}

// The palette's status bar tells which ground the sheet has.
const dangerOn = { dark: lightColors.danger, light: darkColors.danger };

const themedStyles = themed((colors) =>
  StyleSheet.create({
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
