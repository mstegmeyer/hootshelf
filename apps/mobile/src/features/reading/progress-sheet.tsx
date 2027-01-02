import {
  audiobookOnly,
  clock,
  outrankedBy,
  percent,
  toIsoDate,
} from "@hootshelf/core";
import { router, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { getBook } from "../../data/library.ts";
import {
  isRemovableEntry,
  logProgress,
  type RefusalCode,
  removeProgress,
} from "../../data/queue.ts";
import { getMyReading } from "../../data/reading.ts";
import { useFormat } from "../../format.ts";
import { localDb } from "../../local-db.ts";
import { fonts } from "../../theme.ts";
import { themed, useColors, useThemed } from "../../use-colors.ts";
import { useLocalData } from "../../use-local-data.ts";
import { useSession } from "../session/session.ts";
import { Chevron } from "../shell/chevron.tsx";
import {
  Field,
  PrimaryButton,
  SecondaryButton,
} from "../shell/form-controls.tsx";
import { SegmentedControl } from "../shell/segmented-control.tsx";
import { useSelectedOnFocus } from "../shell/selected-on-focus.ts";
import { DateField, RefusalText, SheetContent } from "../shell/sheet.tsx";
import { PlatformSymbol } from "../shell/symbol.tsx";
import { saveChange } from "../sync/save-change.ts";
import { askFormat } from "./ask-format.ts";
import { ProgressBar } from "./book-reading.tsx";
import { canSaveProgress, beyondEnd as pastEnd } from "./progress-form.ts";
import { useReadingRefusal } from "./refusal.ts";
import { TimeFields } from "./time-fields.tsx";
import { useFinish } from "./use-finish.ts";

/**
 * Follows the web's progress dialog: the last page finishes the book too,
 * and the read-through's entries are folded away so that a wrong one can
 * be removed, also offline. Opened with a `page` or a `time`, it has that
 * filled in instead of the place reached.
 */
export function ProgressSheet() {
  const styles = useThemed(themedStyles);
  const colors = useColors();
  const { bookId, page, time } = useLocalSearchParams<{
    bookId: string;
    page?: string;
    time?: string;
  }>();
  // The keyboard would push the sentence on why such a place does not count, and
  // the place itself, out of sight.
  const filledIn = page !== undefined || time !== undefined;
  const { t } = useTranslation(["reading", "common"]);
  const format = useFormat();
  const refusalMessage = useReadingRefusal();
  const finish = useFinish({ from: "sheet" });
  const userId = useSession().user?.id ?? "";
  const book = useLocalData((db) => getBook(db, bookId));
  const current = useLocalData((db) =>
    getMyReading(db, userId, bookId),
  )?.current;
  const entries = current?.entries ?? [];
  // Until a pull, the final entry of a finish has an id only this phone knows.
  const removable = useLocalData(
    (db) =>
      new Set(
        (getMyReading(db, userId, bookId)?.current?.entries ?? [])
          .filter((entry) => isRemovableEntry(db, userId, entry.id))
          .map((entry) => entry.id),
      ),
  );
  // As it was when the sheet opened, so saving does not change what it says.
  const [lastPage] = useState(current?.page ?? null);
  const [lastTime] = useState(current?.time ?? null);
  const [unit, setUnit] = useState<"page" | "time">(
    time === undefined && (page !== undefined || lastTime === null)
      ? "page"
      : "time",
  );
  const [newTime, setNewTime] = useState(
    time === undefined ? lastTime : Number(time),
  );
  const [newPage, setNewPage] = useState(page ?? String(lastPage ?? ""));
  const selectedPage = useSelectedOnFocus(newPage);
  const [totalPages, setTotalPages] = useState("");
  const [date, setDate] = useState(() => toIsoDate(new Date()));
  const [refusal, setRefusal] = useState<string | null>(null);
  const [entriesOpen, setEntriesOpen] = useState(false);
  const [noted, setNoted] = useState(false);
  if (!book) return null;

  const pageCount = book.pageCount ?? (Number(totalPages) || undefined);
  const added = book.pageCount ? undefined : pageCount;
  const reached = Number(newPage);
  const since = reached - (lastPage ?? 0);
  const { duration } = book;
  // With nothing but the audiobook there are no pages to choose.
  const timeOnly = audiobookOnly(book);
  const inTime = duration !== null && (timeOnly || unit === "time");
  const beyondEnd = inTime && pastEnd(newTime, duration);
  const beyondLastPage =
    !inTime && !!book.pageCount && newPage !== "" && reached > book.pageCount;
  const canSave = inTime
    ? canSaveProgress({ inTime, time: newTime, duration })
    : canSaveProgress({ inTime, page: newPage });

  const save = (mode: "save" | "finish") => {
    let asked = false;
    let refused: RefusalCode | null;
    if (mode === "finish") {
      ({ refused, asked } = finish(
        book,
        current ? { status: current.status } : null,
        { date, pageCount: added },
      ));
    } else {
      refused = saveChange((db, actor) =>
        inTime
          ? logProgress(db, actor, { bookId, date, time: newTime ?? 0 })
          : logProgress(db, actor, {
              bookId,
              date,
              page: reached,
              pageCount: added,
            }),
      );
      // The last page finishes the book too.
      const saved = getMyReading(localDb, userId, bookId)?.current;
      asked =
        !refused &&
        current?.status !== "read" &&
        !!saved &&
        askFormat({ bookId, readingId: saved.id, from: "sheet" });
    }
    if (refused) setRefusal(refusalMessage(refused, pageCount, duration));
    else if (!asked) router.back();
  };

  const remove = (progressId: string) => {
    const refused = saveChange((db, actor) =>
      removeProgress(db, actor, { bookId, progressId }),
    );
    setRefusal(refused ? refusalMessage(refused, pageCount, duration) : null);
  };

  const placeOf = (entry: { page: number | null; time: number | null }) =>
    entry.time !== null
      ? duration
        ? t("timeOf", { time: clock(entry.time), total: clock(duration) })
        : clock(entry.time)
      : book.pageCount
        ? t("pageOf", { page: entry.page, total: book.pageCount })
        : t("page", { page: entry.page });

  // A lower page than one already logged that day saves, but does not count.
  const outranked =
    !beyondEnd &&
    !beyondLastPage &&
    (inTime ? newTime !== null : newPage !== "")
      ? outrankedBy(
          entries,
          {
            date,
            page: inTime ? null : reached,
            time: inTime ? newTime : null,
          },
          { pageCount: pageCount ?? null, duration },
        )
      : undefined;
  // The note points at the list, so it opens it. It stays open when the note
  // goes, as that happens by removing an entry from it.
  if (noted !== !!outranked) {
    setNoted(!!outranked);
    if (outranked) setEntriesOpen(true);
  }

  return (
    <SheetContent
      title={t("progress.title")}
      subtitle={book.title}
      footer={
        <>
          <RefusalText
            message={
              beyondEnd
                ? t("refused.beyondEnd", { total: format.length(duration) })
                : beyondLastPage
                  ? t("progress.beyondLastPage", { count: book.pageCount })
                  : refusal
            }
          />
          <PrimaryButton
            label={t("common:form.save")}
            disabled={!canSave || beyondLastPage}
            onPress={() => save("save")}
          />
          <SecondaryButton
            label={t("progress.finished")}
            onPress={() => save("finish")}
          />
        </>
      }
    >
      {duration !== null && !timeOnly && (
        <SegmentedControl
          label={t("progress.unit")}
          value={unit}
          options={[
            { value: "page", label: t("progress.unitPage") },
            { value: "time", label: t("progress.unitTime") },
          ]}
          onChange={setUnit}
        />
      )}
      {inTime ? (
        <View style={styles.timeLine}>
          <TimeFields
            label={t("progress.time")}
            value={newTime}
            onChange={setNewTime}
            withSeconds
            large
            autoFocus={!filledIn}
          />
          <Text style={styles.of}>
            {t("progress.of", { total: clock(duration) })}
          </Text>
        </View>
      ) : (
        <View style={styles.pageGroup}>
          <Text style={styles.label}>{t("progress.page")}</Text>
          <View style={styles.pageLine}>
            <TextInput
              {...selectedPage}
              accessibilityLabel={t("progress.page")}
              value={newPage}
              onChangeText={setNewPage}
              keyboardType="number-pad"
              maxLength={6}
              autoFocus={!filledIn}
              style={styles.pageInput}
            />
            {book.pageCount ? (
              <Text style={styles.of}>
                {t("progress.of", { total: book.pageCount })}
              </Text>
            ) : null}
          </View>
        </View>
      )}
      {inTime || book.pageCount ? null : (
        <Field
          label={t("progress.totalPages")}
          hint={t("progress.totalPagesHint")}
          value={totalPages}
          onChangeText={setTotalPages}
          keyboardType="number-pad"
          maxLength={6}
        />
      )}
      {inTime && newTime !== null && !beyondEnd ? (
        <View style={styles.progress}>
          <ProgressBar value={percent(newTime, duration)} />
          <Text style={styles.progressText}>
            {t("progress.percent", { percent: percent(newTime, duration) })}
            {lastTime !== null &&
              newTime > lastTime &&
              ` · ${t("progress.sinceTime", { amount: format.length(newTime - lastTime) })}`}
          </Text>
        </View>
      ) : null}
      {!inTime && pageCount && newPage !== "" && !beyondLastPage ? (
        <View style={styles.progress}>
          <ProgressBar value={percent(reached, pageCount)} />
          <Text style={styles.progressText}>
            {t("progress.percent", { percent: percent(reached, pageCount) })}
            {lastPage !== null &&
              since > 0 &&
              ` · ${t("progress.since", { count: since })}`}
          </Text>
        </View>
      ) : null}
      <DateField
        label={t("progress.date")}
        value={date}
        onChange={setDate}
        maximumDate={toIsoDate(new Date())}
      />
      {outranked ? (
        <Text style={styles.progressText}>
          {t("progress.outranked", {
            place: placeOf(outranked),
            date: format.day(outranked.date),
          })}
        </Text>
      ) : null}
      {entries.length > 0 ? (
        <View style={[styles.entries, entriesOpen && styles.entriesOpen]}>
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ expanded: entriesOpen }}
            onPress={() => setEntriesOpen(!entriesOpen)}
            style={({ pressed }) => [
              styles.entriesHeading,
              pressed && styles.pressed,
            ]}
          >
            <Text style={styles.entriesTitle}>{t("progress.entries")}</Text>
            <Text style={styles.entriesCount}>
              {t("progress.entryCount", { count: entries.length })}
            </Text>
            <Chevron direction={entriesOpen ? "down" : "right"} />
          </Pressable>
          {entriesOpen ? (
            <>
              <Text style={styles.progressText}>
                {t("progress.entriesHint")}
              </Text>
              <View style={styles.entryList}>
                {entries.map((entry, index) => {
                  const place = placeOf(entry);
                  const day = format.day(entry.date);
                  return (
                    <View
                      key={entry.id}
                      style={[styles.entry, index > 0 && styles.entryDivided]}
                    >
                      <View style={styles.entryText}>
                        <Text style={styles.entryPlace}>{place}</Text>
                        <Text style={styles.progressText}>{day}</Text>
                      </View>
                      {removable.has(entry.id) ? (
                        <Pressable
                          accessibilityRole="button"
                          accessibilityLabel={t("progress.removeEntry", {
                            place,
                            date: day,
                          })}
                          onPress={() => remove(entry.id)}
                          style={({ pressed }) => [
                            styles.removeEntry,
                            pressed && styles.pressed,
                          ]}
                        >
                          <PlatformSymbol
                            name="trash"
                            size={18}
                            color={colors.inkMuted}
                          />
                        </Pressable>
                      ) : null}
                    </View>
                  );
                })}
              </View>
            </>
          ) : null}
        </View>
      ) : null}
    </SheetContent>
  );
}

const themedStyles = themed((colors) =>
  StyleSheet.create({
    pageGroup: { gap: 8 },
    label: {
      fontSize: 13,
      lineHeight: 18,
      fontWeight: "600",
      color: colors.ink,
    },
    pageLine: { flexDirection: "row", alignItems: "baseline", gap: 12 },
    // The length moves below the fields on a narrow phone.
    timeLine: {
      flexDirection: "row",
      flexWrap: "wrap",
      alignItems: "baseline",
      columnGap: 12,
      rowGap: 8,
    },
    pageInput: {
      width: 132,
      height: 64,
      paddingHorizontal: 14,
      borderWidth: 1,
      borderColor: colors.control,
      borderRadius: 12,
      backgroundColor: colors.surface,
      fontFamily: fonts.title,
      fontSize: 36,
      color: colors.ink,
      fontVariant: ["tabular-nums"],
    },
    of: { fontSize: 18, lineHeight: 24, color: colors.inkMuted },
    progress: { gap: 8 },
    progressText: { fontSize: 14, lineHeight: 20, color: colors.inkMuted },
    entries: {
      gap: 8,
      borderTopWidth: 1,
      borderBottomWidth: 1,
      borderColor: colors.border,
      paddingBottom: 1,
    },
    entriesOpen: { paddingBottom: 12 },
    entriesHeading: {
      flexDirection: "row",
      alignItems: "center",
      gap: 8,
      minHeight: 48,
      // The turned chevron reaches past its box, and so past the rows' edge.
      paddingRight: 3,
    },
    entriesTitle: {
      fontSize: 14,
      lineHeight: 20,
      fontWeight: "600",
      color: colors.ink,
    },
    entriesCount: {
      flex: 1,
      textAlign: "right",
      fontSize: 14,
      lineHeight: 20,
      color: colors.inkMuted,
    },
    pressed: { opacity: 0.5 },
    entryList: {
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: 12,
      backgroundColor: colors.surface,
    },
    entry: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: 12,
      paddingLeft: 14,
      paddingRight: 4,
      paddingVertical: 4,
    },
    removeEntry: {
      width: 44,
      height: 44,
      alignItems: "center",
      justifyContent: "center",
    },
    entryDivided: {
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: colors.border,
    },
    entryText: { flexShrink: 1 },
    entryPlace: {
      fontSize: 15,
      lineHeight: 20,
      color: colors.ink,
      fontVariant: ["tabular-nums"],
    },
  }),
);
