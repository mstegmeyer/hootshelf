import {
  dateSteps,
  endsBeforeStart,
  maxReviewNote,
  type ReadFormat,
  readFormats,
  toIsoDate,
} from "@hootshelf/core";
import { useMutation } from "@tanstack/react-query";
import { useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import {
  StyleSheet,
  Switch,
  Text,
  useWindowDimensions,
  View,
} from "react-native";
import { finishBook, type RefusalCode, setReview } from "../../data/queue.ts";
import { getMyReading } from "../../data/reading.ts";
import { themed, useColors, useThemed } from "../../use-colors.ts";
import { useLocalData } from "../../use-local-data.ts";
import { callServer, errorCode, useErrorMessage } from "../server/call.ts";
import { NeedsServerHint } from "../server/needs-server.tsx";
import { useSession } from "../session/session.ts";
import { Field, PrimaryButton } from "../shell/form-controls.tsx";
import { useCloseWhileOpen } from "../shell/only-while-open.ts";
import { SegmentedControl } from "../shell/segmented-control.tsx";
import { DateField, RefusalText, SheetContent } from "../shell/sheet.tsx";
import { refresh, useServerReachable, useSyncState } from "../sync/refresh.ts";
import { saveChange } from "../sync/save-change.ts";
import { useReadingRefusal } from "./refusal.ts";

const lineHeight = 22;
// The field's padding and border, above and below the lines.
const chrome = 26;

/**
 * Changes the note, the format and the dates of a finished read-through. Only
 * what differs is sent, so a rating given elsewhere meanwhile stays, and saving
 * again after an error sends the rest. The start date needs the server.
 */
export function EditReadingSheet() {
  const styles = useThemed(themedStyles);
  const { bookId } = useLocalSearchParams<{ bookId: string }>();
  const { t } = useTranslation(["reading", "common", "library"]);
  const refusalMessage = useReadingRefusal();
  const errorMessage = useErrorMessage();
  const reachable = useServerReachable();
  const { readFormat } = useSyncState();
  const { fontScale } = useWindowDimensions();
  const userId = useSession().user?.id ?? "";
  const current = useLocalData((db) =>
    getMyReading(db, userId, bookId),
  )?.current;
  const [note, setNote] = useState(() => current?.note ?? "");
  // A format filled in elsewhere meanwhile is not to be sent back over.
  const [openedWith] = useState<ReadFormat | null>(current?.format ?? null);
  const [readAs, setReadAs] = useState(openedWith);
  const [startedOn, setStartedOn] = useState(current?.startedOn ?? null);
  const [endedOn, setEndedOn] = useState(current?.endedOn ?? null);
  const close = useCloseWhileOpen();

  const saveStart = async () => {
    // The server checks the date against what it has: waiting changes go first.
    await refresh();
    await callServer((api) =>
      api.reading.books[":bookId"]["start-date"].$put({
        param: { bookId },
        json: { date: startedOn },
      }),
    );
    // The phone checks the finish date against its copy.
    await refresh();
  };
  const save = useMutation({
    mutationFn: async (): Promise<RefusalCode | null> => {
      if (current?.status !== "read") return "not_finished";
      if (endsBeforeStart(startedOn, endedOn)) return "ends_before_start";
      for (const step of dateSteps(current, { startedOn, endedOn })) {
        if (step === "start") {
          await saveStart();
          continue;
        }
        const refused = saveChange((db, actor) =>
          finishBook(db, actor, { bookId, date: endedOn }),
        );
        if (refused) return refused;
      }
      const review = {
        ...((note.trim() || null) !== current.note && { note }),
        ...(readAs !== openedWith && { format: readAs }),
      };
      if (Object.keys(review).length === 0) return null;
      return saveChange((db, actor) =>
        setReview(db, actor, { bookId, readingId: current.id, ...review }),
      );
    },
    onSuccess: (refused) => {
      if (!refused) close();
    },
    // Without a connection the queue still takes the note and the finish date.
    networkMode: "always",
  });
  const failure = () => {
    if (save.data) return refusalMessage(save.data);
    if (!save.error) return null;
    return errorCode(save.error) === "ends_before_start"
      ? refusalMessage("ends_before_start")
      : errorMessage(save.error);
  };

  return (
    <SheetContent
      title={t("review.noteAndDates")}
      footer={
        <>
          <RefusalText message={failure()} />
          <PrimaryButton
            label={t("common:form.save")}
            busy={save.isPending}
            onPress={() => save.mutate()}
          />
        </>
      }
    >
      <Field
        label={t("review.note")}
        value={note}
        onChangeText={setNote}
        maxLength={maxReviewNote}
        multiline
        // Five lines, then the text scrolls and the sheet stops growing.
        style={[
          styles.note,
          { maxHeight: 5 * lineHeight * fontScale + chrome },
        ]}
      />
      {readFormat && (
        <View style={styles.readAs}>
          {/* The control carries the label for screen readers. */}
          <Text accessible={false} style={styles.readAsLabel}>
            {t("format.readAs")}
          </Text>
          <SegmentedControl
            label={t("format.readAs")}
            options={readFormats.map((value) => ({
              value,
              label: t(`library:format.${value}`),
            }))}
            value={readAs ?? undefined}
            onChange={setReadAs}
            onClear={() => setReadAs(null)}
          />
        </View>
      )}
      <DateOrUnknown
        label={t("startDate.date")}
        value={startedOn}
        suggestion={endedOn}
        onChange={setStartedOn}
        disabled={!reachable}
      />
      {!reachable && <NeedsServerHint />}
      <DateOrUnknown
        label={t("finishDate.date")}
        value={endedOn}
        onChange={setEndedOn}
      />
    </SheetContent>
  );
}

/** A day up to today, or that the user does not remember it (null). */
function DateOrUnknown({
  label,
  value,
  suggestion = null,
  onChange,
  disabled = false,
}: {
  label: string;
  value: string | null;
  /** The day to begin with once the date is known; today without one. */
  suggestion?: string | null;
  onChange: (value: string | null) => void;
  disabled?: boolean;
}) {
  const colors = useColors();
  const styles = useThemed(themedStyles);
  const { t } = useTranslation("reading");
  const today = toIsoDate(new Date());
  // Kept while the date is unknown, so that turning that off brings it back.
  const [chosen, setChosen] = useState(value);
  const day = chosen ?? suggestion ?? today;
  return (
    <View>
      <DateField
        label={label}
        value={day}
        onChange={(next) => {
          setChosen(next);
          onChange(next);
        }}
        maximumDate={today}
        disabled={disabled || value === null}
      />
      <View style={[styles.unknown, disabled && styles.disabled]}>
        <Text style={styles.unknownLabel}>{t("review.dateUnknown")}</Text>
        <Switch
          accessibilityLabel={`${label}: ${t("review.dateUnknown")}`}
          value={value === null}
          onValueChange={(unknown) => {
            setChosen(day);
            onChange(unknown ? null : day);
          }}
          disabled={disabled}
          trackColor={{ true: colors.accent }}
          style={styles.switch}
        />
      </View>
    </View>
  );
}

const themedStyles = themed((colors) =>
  StyleSheet.create({
    note: {
      minHeight: 96,
      paddingHorizontal: 14,
      paddingTop: 12,
      paddingBottom: 12,
      borderWidth: 1,
      borderColor: colors.control,
      borderRadius: 10,
      backgroundColor: colors.surface,
      fontSize: 16,
      lineHeight,
      color: colors.ink,
      textAlignVertical: "top",
    },
    readAs: { gap: 6 },
    readAsLabel: {
      fontSize: 13,
      lineHeight: 18,
      fontWeight: "600",
      color: colors.ink,
    },
    unknown: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: 12,
      minHeight: 44,
    },
    disabled: { opacity: 0.5 },
    // React Native puts a switch at the top of its row otherwise.
    switch: { alignSelf: "center" },
    unknownLabel: {
      flexShrink: 1,
      fontSize: 15,
      lineHeight: 20,
      color: colors.inkMuted,
    },
  }),
);
