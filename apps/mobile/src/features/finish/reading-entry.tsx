import { maxReviewNote, readFormats } from "@hootshelf/core";
import { router, useLocalSearchParams } from "expo-router";
import { useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import {
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from "react-native";
import { getBook } from "../../data/library.ts";
import { finishBook } from "../../data/queue.ts";
import { getMyReading } from "../../data/reading.ts";
import { useFormat } from "../../format.ts";
import { themed, useColors, useThemed } from "../../use-colors.ts";
import { useLocalData } from "../../use-local-data.ts";
import { useToday } from "../../use-today.ts";
import { dropClearing } from "../reading/clear-status.ts";
import { NeedsServerHint } from "../server/needs-server.tsx";
import { useSession } from "../session/session.ts";
import { DateChip } from "../shell/date-chip.tsx";
import { PrimaryButton } from "../shell/form-controls.tsx";
import { useCloseWhileOpen } from "../shell/only-while-open.ts";
import { SegmentedControl } from "../shell/segmented-control.tsx";
import { RefusalText, SheetContent } from "../shell/sheet.tsx";
import { useServerReachable, useSyncState } from "../sync/refresh.ts";
import {
  type Control,
  RatingStars,
  SavedLine,
  useReadingChoices,
} from "./choices.tsx";
import { StartDay } from "./start-day.tsx";

const lineHeight = 22;
// The field's padding and border, above and below the lines.
const chrome = 26;

export function ReadingEntrySheet() {
  const params = useLocalSearchParams<{ bookId: string; readingId: string }>();
  return <ReadingEntry {...params} />;
}

/**
 * A finished or stopped read-through with the controls of the moment of
 * finishing. The days of an earlier one cannot be changed.
 */
export function ReadingEntry({
  bookId,
  readingId,
}: {
  bookId: string;
  readingId: string;
}) {
  const styles = useThemed(themedStyles);
  const colors = useColors();
  const { t } = useTranslation(["finish", "reading", "library"]);
  const format = useFormat();
  const today = useToday();
  const { fontScale } = useWindowDimensions();
  const { readFormat } = useSyncState();
  const reachable = useServerReachable();
  const userId = useSession().user?.id ?? "";
  const book = useLocalData((db) => getBook(db, bookId, userId));
  const mine = useLocalData((db) => getMyReading(db, userId, bookId));
  const current = mine?.current?.id === readingId ? mine.current : undefined;
  const entry = current ?? mine?.earlier.find(({ id }) => id === readingId);
  const choices = useReadingChoices(bookId, readingId, entry?.note);
  const close = useCloseWhileOpen();
  const noteTop = useRef(0);
  const noteInSight = useRef<number | null>(null);
  const isGone =
    !book || (entry?.status !== "read" && entry?.status !== "abandoned");
  // biome-ignore lint/correctness/useExhaustiveDependencies: closes once
  useEffect(() => {
    if (isGone) close();
  }, [isGone]);
  if (!book || !entry) return null;

  const { startedOn, endedOn } = entry;
  const started = startedOn
    ? t("reading:book.started", { date: format.day(startedOn) })
    : t("reading:book.startedUndated");
  const ended = endedOn
    ? t(
        entry.status === "read"
          ? "reading:book.finishedOn"
          : "reading:book.stoppedOn",
        { date: format.day(endedOn) },
      )
    : entry.status === "read" && t("reading:book.finishedUndated");
  const saveDay = (day: string | null) => {
    if (day === endedOn) return null;
    dropClearing(bookId);
    choices.change("day", (db, actor) =>
      finishBook(db, actor, { bookId, date: day }),
    );
    return null;
  };
  const under = (control: Control) => (
    <>
      <SavedLine shown={choices.saved === control} color={colors.ink} />
      {choices.problem?.control === control && (
        <RefusalText message={choices.problem.text} />
      )}
    </>
  );

  return (
    <SheetContent
      title={book.title}
      inSight={noteInSight}
      footer={<PrimaryButton label={t("done")} onPress={() => router.back()} />}
    >
      <RatingStars
        rating={entry.rating}
        onChange={(rating) => choices.review("stars", { rating })}
        on={colors.accent}
        off={colors.inkMuted}
      />
      {under("stars")}
      {readFormat && (
        <View>
          <Text style={styles.label}>{t("reading:format.readAs")}</Text>
          <SegmentedControl
            label={t("reading:format.readAs")}
            options={readFormats.map((value) => ({
              value,
              label: t(`library:format.${value}`),
            }))}
            value={entry.format ?? undefined}
            onChange={(value) => choices.review("format", { format: value })}
            onClear={() => choices.review("format", { format: null })}
          />
          {under("format")}
        </View>
      )}
      <TextInput
        // Empty, the placeholder names the field.
        accessibilityLabel={choices.note ? t("note") : undefined}
        placeholder={t("note")}
        placeholderTextColor={colors.inkMuted}
        value={choices.note}
        onChangeText={choices.typeNote}
        onLayout={({ nativeEvent }) => {
          noteTop.current = nativeEvent.layout.y;
        }}
        onFocus={() => {
          noteInSight.current = noteTop.current;
        }}
        onBlur={() => {
          noteInSight.current = null;
          choices.keepNote();
        }}
        maxLength={maxReviewNote}
        multiline
        // Five lines, then the text scrolls and the sheet stops growing.
        style={[
          styles.note,
          { maxHeight: 5 * lineHeight * fontScale + chrome },
        ]}
      />
      {under("note")}
      {current?.status === "read" ? (
        <>
          <StartDay
            bookId={bookId}
            startedOn={startedOn}
            max={endedOn ?? today}
          />
          {!reachable && <NeedsServerHint />}
          <DateChip
            value={endedOn}
            label={ended || ""}
            min={startedOn ?? undefined}
            max={today}
            unknown
            save={saveDay}
          />
          {under("day")}
        </>
      ) : (
        <View style={styles.days}>
          <Text style={styles.day}>{started}</Text>
          {ended && <Text style={styles.day}>{ended}</Text>}
        </View>
      )}
    </SheetContent>
  );
}

const themedStyles = themed((colors) =>
  StyleSheet.create({
    label: {
      marginBottom: 6,
      fontSize: 13,
      lineHeight: 18,
      fontWeight: "600",
      color: colors.ink,
    },
    note: {
      minHeight: 72,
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
    days: { alignItems: "center", gap: 4 },
    day: { fontSize: 15, lineHeight: 20, color: colors.inkMuted },
  }),
);
